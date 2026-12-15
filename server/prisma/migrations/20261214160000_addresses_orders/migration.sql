-- Endereços e pedidos: a tabela "Order" do modelo antigo (valores em Float,
-- itens, endereço e histórico em JSON, status em texto livre) é recriada.
-- Escrita à mão: o diff do Prisma alteraria a tabela coluna por coluna, o que
-- só funciona com ela vazia e esconde que os dados antigos seriam descartados.

-- Recusa rodar se já houver pedidos, em vez de apagá-los sem aviso
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "Order") THEN
        RAISE EXCEPTION 'A tabela "Order" tem pedidos no formato antigo. Converta ou apague os pedidos antes desta migration.';
    END IF;
END $$;

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'CONFIRMED', 'ASSIGNED', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CARD_ON_DELIVERY');

-- Endereços: coordenadas opcionais e busca pelo dono
ALTER TABLE "Address" ALTER COLUMN "lat" DROP NOT NULL,
ALTER COLUMN "lng" DROP NOT NULL;

CREATE INDEX "Address_userId_idx" ON "Address"("userId");

-- Pedido no formato novo (a tabela antiga está vazia, conferido acima)
DROP TABLE "Order";

CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING',
    "paymentMethod" "PaymentMethod" NOT NULL,
    "changeForCents" INTEGER,
    "subtotalCents" INTEGER NOT NULL,
    "deliveryFeeCents" INTEGER NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "paidAt" TIMESTAMP(3),
    "shippingLabel" TEXT NOT NULL,
    "shippingAddress" TEXT NOT NULL,
    "shippingCity" TEXT NOT NULL,
    "shippingState" TEXT NOT NULL,
    "shippingZip" TEXT NOT NULL,
    "shippingLat" DOUBLE PRECISION,
    "shippingLng" DOUBLE PRECISION,
    "deliveryPartnerId" TEXT,
    "deliveryCode" TEXT NOT NULL,
    "deliveryCodeAttempts" INTEGER NOT NULL DEFAULT 0,
    "deliveryCodeLockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" SERIAL NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT,
    "name" TEXT NOT NULL,
    "image" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "priceCents" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderStatusEvent" (
    "id" SERIAL NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL,
    "actorRole" "UserRole" NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderStatusEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Order_userId_createdAt_idx" ON "Order"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Order_deliveryPartnerId_status_idx" ON "Order"("deliveryPartnerId", "status");

-- CreateIndex
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");

-- CreateIndex
CREATE INDEX "OrderItem_productId_idx" ON "OrderItem"("productId");

-- CreateIndex
CREATE INDEX "OrderStatusEvent_orderId_idx" ON "OrderStatusEvent"("orderId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_deliveryPartnerId_fkey" FOREIGN KEY ("deliveryPartnerId") REFERENCES "DeliveryPartner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderStatusEvent" ADD CONSTRAINT "OrderStatusEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Regras garantidas pelo banco, mesmo para escritas fora da API
ALTER TABLE "Address" ADD CONSTRAINT "Address_state_uf" CHECK ("state" ~ '^[A-Z]{2}$');
ALTER TABLE "Address" ADD CONSTRAINT "Address_zip_digits" CHECK ("zip" ~ '^[0-9]{8}$');
ALTER TABLE "Address" ADD CONSTRAINT "Address_coordinates_valid" CHECK (
    ("lat" IS NULL AND "lng" IS NULL)
    OR ("lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180)
);

ALTER TABLE "Order" ADD CONSTRAINT "Order_subtotalCents_positive" CHECK ("subtotalCents" > 0);
ALTER TABLE "Order" ADD CONSTRAINT "Order_deliveryFeeCents_not_negative" CHECK ("deliveryFeeCents" >= 0);
ALTER TABLE "Order" ADD CONSTRAINT "Order_total_matches" CHECK ("totalCents" = "subtotalCents" + "deliveryFeeCents");
ALTER TABLE "Order" ADD CONSTRAINT "Order_changeFor_cash_above_total" CHECK (
    "changeForCents" IS NULL OR ("paymentMethod" = 'CASH' AND "changeForCents" > "totalCents")
);
ALTER TABLE "Order" ADD CONSTRAINT "Order_deliveryCode_digits" CHECK ("deliveryCode" ~ '^[0-9]{6}$');
ALTER TABLE "Order" ADD CONSTRAINT "Order_deliveryCodeAttempts_not_negative" CHECK ("deliveryCodeAttempts" >= 0);
-- entregue é sempre pago (pagamento na entrega), e só o entregue é pago
ALTER TABLE "Order" ADD CONSTRAINT "Order_paid_when_delivered" CHECK (("status" = 'DELIVERED') = ("paidAt" IS NOT NULL));

ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_priceCents_positive" CHECK ("priceCents" > 0);
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_quantity_positive" CHECK ("quantity" > 0);
