-- Várias lojas: cada produto, pedido e entregador passa a ser de uma loja.
-- Tudo o que já existe vai para a loja 1 (MucuriFood), com as mesmas regras de
-- entrega de antes (R$ 4,99, grátis acima de R$ 60) e o endereço que estava em
-- StoreLocation. Nenhum dado é apagado: só a tabela StoreLocation, depois de
-- copiada.

-- CreateEnum
CREATE TYPE "StoreStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED');

-- CreateTable
CREATE TABLE "Store" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "logo" TEXT NOT NULL DEFAULT '',
    "status" "StoreStatus" NOT NULL DEFAULT 'PENDING',
    "isOpen" BOOLEAN NOT NULL DEFAULT false,
    "address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "zip" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "deliveryFeeCents" INTEGER NOT NULL,
    "freeDeliveryAboveCents" INTEGER,
    "minOrderCents" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Store_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Store_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length("slug") <= 60),
    CONSTRAINT "Store_name_not_blank" CHECK (length(btrim("name")) > 0),
    CONSTRAINT "Store_deliveryFeeCents_not_negative" CHECK ("deliveryFeeCents" >= 0),
    CONSTRAINT "Store_freeDeliveryAboveCents_positive" CHECK ("freeDeliveryAboveCents" IS NULL OR "freeDeliveryAboveCents" > 0),
    CONSTRAINT "Store_minOrderCents_not_negative" CHECK ("minOrderCents" >= 0),
    CONSTRAINT "Store_state_uf" CHECK ("state" IS NULL OR "state" ~ '^[A-Z]{2}$'),
    CONSTRAINT "Store_zip_digits" CHECK ("zip" IS NULL OR "zip" ~ '^[0-9]{8}$'),
    CONSTRAINT "Store_coordinates_valid" CHECK (
        ("lat" IS NULL OR "lat" BETWEEN -90 AND 90) AND ("lng" IS NULL OR "lng" BETWEEN -180 AND 180)
    ),
    -- endereço completo, com o ponto no mapa, ou nenhum
    CONSTRAINT "Store_location_complete" CHECK (
        num_nulls("address", "city", "state", "zip", "lat", "lng") IN (0, 6)
    )
);

-- CreateIndex
CREATE UNIQUE INDEX "Store_slug_key" ON "Store"("slug");

-- CreateIndex
CREATE INDEX "Store_status_idx" ON "Store"("status");

-- Loja 1: ativa e aberta, como o site funcionava até aqui
INSERT INTO "Store" ("id", "slug", "name", "status", "isOpen", "deliveryFeeCents", "freeDeliveryAboveCents", "updatedAt")
VALUES ('09a09842-af75-454d-8d3f-809dad4e53da', 'mucurifood', 'MucuriFood', 'ACTIVE', true, 499, 6000, CURRENT_TIMESTAMP);

-- o endereço cadastrado em /admin/store, se houver
UPDATE "Store" AS s
SET "address" = l."address", "city" = l."city", "state" = l."state", "zip" = l."zip", "lat" = l."lat", "lng" = l."lng"
FROM "StoreLocation" AS l
WHERE s."id" = '09a09842-af75-454d-8d3f-809dad4e53da' AND l."id" = 1;

-- AlterTable: a coluna nasce vazia, recebe a loja 1 e só então fica obrigatória
ALTER TABLE "Product" ADD COLUMN "storeId" TEXT;
UPDATE "Product" SET "storeId" = '09a09842-af75-454d-8d3f-809dad4e53da';
ALTER TABLE "Product" ALTER COLUMN "storeId" SET NOT NULL;

ALTER TABLE "Order" ADD COLUMN "storeId" TEXT;
UPDATE "Order" SET "storeId" = '09a09842-af75-454d-8d3f-809dad4e53da';
ALTER TABLE "Order" ALTER COLUMN "storeId" SET NOT NULL;

ALTER TABLE "DeliveryPartner" ADD COLUMN "storeId" TEXT;
UPDATE "DeliveryPartner" SET "storeId" = '09a09842-af75-454d-8d3f-809dad4e53da';
ALTER TABLE "DeliveryPartner" ALTER COLUMN "storeId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "Product_storeId_isActive_idx" ON "Product"("storeId", "isActive");

-- CreateIndex
CREATE INDEX "Order_storeId_status_createdAt_idx" ON "Order"("storeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "DeliveryPartner_storeId_idx" ON "DeliveryPartner"("storeId");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryPartner" ADD CONSTRAINT "DeliveryPartner_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- DropTable: o endereço já foi copiado para a loja 1
DROP TABLE "StoreLocation";
