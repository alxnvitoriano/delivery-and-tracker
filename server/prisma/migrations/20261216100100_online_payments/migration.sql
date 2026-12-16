-- Pagamento online de um pedido, no Mercado Pago (Orders API)

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'REFUNDED', 'REFUND_FAILED');

-- Mudança de etapa automática (pagamento aprovado, Pix vencido) não tem papel
-- AlterTable
ALTER TABLE "OrderStatusEvent" ALTER COLUMN "actorRole" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "statusDetail" TEXT NOT NULL DEFAULT '',
    "amountCents" INTEGER NOT NULL,
    "providerOrderId" TEXT,
    "providerPaymentId" TEXT,
    "pixQrCode" TEXT,
    "pixQrCodeBase64" TEXT,
    "pixTicketUrl" TEXT,
    "expiresAt" TIMESTAMP(3),
    "checkedAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Payment_orderId_key" ON "Payment"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_providerOrderId_key" ON "Payment"("providerOrderId");

-- CreateIndex
CREATE INDEX "Payment_status_expiresAt_idx" ON "Payment"("status", "expiresAt");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Regras que o Prisma não expressa (os repositórios em memória dos testes repetem estas)
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amountCents_positive" CHECK ("amountCents" > 0);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_refundedAt_when_refunded" CHECK (("status" = 'REFUNDED') = ("refundedAt" IS NOT NULL));

-- Antes, todo pedido ficava pago só na entrega. Agora:
-- - entregue continua exigindo pago;
-- - na entrega (dinheiro, maquininha), pago só quando entregue;
-- - online, a loja só recebe o pedido pago (fora "aguardando pagamento" e cancelado);
-- - "aguardando pagamento" só existe em pedido online e ainda sem pagamento.
ALTER TABLE "Order" DROP CONSTRAINT "Order_paid_when_delivered";
ALTER TABLE "Order" ADD CONSTRAINT "Order_paid_when_delivered" CHECK ("status" <> 'DELIVERED' OR "paidAt" IS NOT NULL);
ALTER TABLE "Order" ADD CONSTRAINT "Order_offline_paid_on_delivery" CHECK (
    "paymentMethod" IN ('PIX', 'CARD_ONLINE') OR ("status" = 'DELIVERED') = ("paidAt" IS NOT NULL)
);
ALTER TABLE "Order" ADD CONSTRAINT "Order_online_paid_before_store" CHECK (
    "paymentMethod" NOT IN ('PIX', 'CARD_ONLINE') OR "status" IN ('AWAITING_PAYMENT', 'CANCELLED') OR "paidAt" IS NOT NULL
);
ALTER TABLE "Order" ADD CONSTRAINT "Order_awaiting_payment_online" CHECK (
    "status" <> 'AWAITING_PAYMENT' OR ("paymentMethod" IN ('PIX', 'CARD_ONLINE') AND "paidAt" IS NULL)
);
