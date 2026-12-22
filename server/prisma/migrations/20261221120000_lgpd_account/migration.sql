-- LGPD: aceite dos termos no cadastro e exclusão da conta a pedido do titular.
-- Só acrescenta colunas que aceitam nulo: nenhum dado existente muda.
ALTER TABLE "User" ADD COLUMN "termsAcceptedAt" TIMESTAMP(3),
ADD COLUMN "termsVersion" TEXT,
ADD COLUMN "deletedAt" TIMESTAMP(3);
