-- Taxa da plataforma em cada pedido (R$ 0,99 nos novos, gravada pela API).
-- Os pedidos que já existem ficam com 0: foram feitos antes da taxa.
ALTER TABLE "Order" ADD COLUMN "platformFeeCents" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Order" ADD CONSTRAINT "Order_platformFeeCents_not_negative" CHECK ("platformFeeCents" >= 0);
