-- Catálogo de produtos: preços em centavos, campos obrigatórios, produto
-- oculto e texto de busca. Escrita à mão para converter as colunas no lugar
-- (o diff do Prisma apagaria "price" e "originalPrice" e criaria outras).

-- Preços passam de Float (reais) para Int (centavos)
ALTER TABLE "Product" RENAME COLUMN "price" TO "priceCents";
ALTER TABLE "Product" ALTER COLUMN "priceCents" TYPE INTEGER USING ROUND("priceCents" * 100)::INTEGER;

ALTER TABLE "Product" RENAME COLUMN "originalPrice" TO "originalPriceCents";
ALTER TABLE "Product" ALTER COLUMN "originalPriceCents" DROP DEFAULT;
ALTER TABLE "Product" ALTER COLUMN "originalPriceCents" TYPE INTEGER USING ROUND("originalPriceCents" * 100)::INTEGER;
-- 0 (o padrão antigo) ou um valor que não supera o de venda: sem promoção
UPDATE "Product" SET "originalPriceCents" = NULL WHERE "originalPriceCents" <= "priceCents";

-- Campos com valor padrão deixam de aceitar nulo
UPDATE "Product" SET "description" = '' WHERE "description" IS NULL;
ALTER TABLE "Product" ALTER COLUMN "description" SET NOT NULL;

UPDATE "Product" SET "unit" = 'un' WHERE "unit" IS NULL OR "unit" = 'piece';
ALTER TABLE "Product" ALTER COLUMN "unit" SET DEFAULT 'un';
ALTER TABLE "Product" ALTER COLUMN "unit" SET NOT NULL;

UPDATE "Product" SET "stock" = 0 WHERE "stock" IS NULL;
ALTER TABLE "Product" ALTER COLUMN "stock" SET NOT NULL;

UPDATE "Product" SET "isOrganic" = false WHERE "isOrganic" IS NULL;
ALTER TABLE "Product" ALTER COLUMN "isOrganic" SET NOT NULL;

UPDATE "Product" SET "rating" = 0 WHERE "rating" IS NULL;
ALTER TABLE "Product" ALTER COLUMN "rating" SET NOT NULL;

UPDATE "Product" SET "reviewCount" = 0 WHERE "reviewCount" IS NULL;
ALTER TABLE "Product" ALTER COLUMN "reviewCount" SET NOT NULL;

-- Produto oculto e texto de busca (preenchido pela API ao salvar)
ALTER TABLE "Product" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Product" ADD COLUMN "searchText" TEXT NOT NULL DEFAULT '';

-- Regras garantidas pelo banco, mesmo para escritas fora da API
ALTER TABLE "Product" ADD CONSTRAINT "Product_priceCents_positive" CHECK ("priceCents" > 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_originalPriceCents_above_price"
    CHECK ("originalPriceCents" IS NULL OR "originalPriceCents" > "priceCents");
ALTER TABLE "Product" ADD CONSTRAINT "Product_stock_not_negative" CHECK ("stock" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_rating_range" CHECK ("rating" >= 0 AND "rating" <= 5);
ALTER TABLE "Product" ADD CONSTRAINT "Product_reviewCount_not_negative" CHECK ("reviewCount" >= 0);

-- Listagem da loja: produtos ativos, filtrados por categoria
CREATE INDEX "Product_isActive_category_idx" ON "Product"("isActive", "category");
