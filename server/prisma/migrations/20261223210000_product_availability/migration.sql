-- A loja marca o produto como disponível ou indisponível, sem contar unidades.
-- Só acrescenta: a coluna "stock" continua no banco, sem uso, até uma migration futura.

-- AlterTable
ALTER TABLE "Product" ADD COLUMN "isAvailable" BOOLEAN NOT NULL DEFAULT true;

-- quem estava sem estoque continua fora da vitrine
UPDATE "Product" SET "isAvailable" = false WHERE "stock" = 0;
