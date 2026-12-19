-- Etapa 2 da fase de várias lojas: painel do lojista.
-- Só acrescenta: o papel LOJISTA e o perfil que liga o lojista à loja dele.
-- Nenhum dado existente muda.

-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'LOJISTA';

-- CreateTable
CREATE TABLE "StoreManager" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreManager_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StoreManager_userId_key" ON "StoreManager"("userId");

-- CreateIndex
CREATE INDEX "StoreManager_storeId_idx" ON "StoreManager"("storeId");

-- AddForeignKey
ALTER TABLE "StoreManager" ADD CONSTRAINT "StoreManager_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreManager" ADD CONSTRAINT "StoreManager_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
