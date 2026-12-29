-- Divisão automática do pagamento online: cada loja autoriza a conta dela do
-- Mercado Pago (PaymentAccount), e cada pagamento guarda a conta que recebeu e a
-- parte da plataforma. Só acrescenta: a versão anterior da API continua
-- funcionando com este banco.

-- CreateEnum
CREATE TYPE "PaymentAccountStatus" AS ENUM ('CONNECTED', 'RECONNECT', 'DISCONNECTED');

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "accountId" TEXT,
ADD COLUMN     "applicationFeeCents" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PaymentAccount" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "providerUserId" TEXT NOT NULL,
    "status" "PaymentAccountStatus" NOT NULL DEFAULT 'CONNECTED',
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "renewingAt" TIMESTAMP(3),
    "connectedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentAccount_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaymentAccount_providerUserId_idx" ON "PaymentAccount"("providerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAccount_storeId_providerUserId_key" ON "PaymentAccount"("storeId", "providerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_providerPaymentId_key" ON "Payment"("providerPaymentId");

-- CreateIndex
CREATE INDEX "Payment_accountId_idx" ON "Payment"("accountId");

-- AddForeignKey
ALTER TABLE "PaymentAccount" ADD CONSTRAINT "PaymentAccount_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "PaymentAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- O que o Prisma não descreve no schema:

-- uma conta recebendo por loja
CREATE UNIQUE INDEX "PaymentAccount_connected_store_key" ON "PaymentAccount"("storeId") WHERE "status" = 'CONNECTED';

-- a parte da plataforma sai de dentro do valor pago
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_applicationFeeCents_range"
    CHECK ("applicationFeeCents" >= 0 AND "applicationFeeCents" < "amountCents");
