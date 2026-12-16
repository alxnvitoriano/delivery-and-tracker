-- Pagamento online (Mercado Pago). Só os valores novos dos enums: o Postgres não
-- deixa usar um valor de enum na mesma transação em que ele foi criado, então
-- os CHECKs que usam estes valores ficam na migration seguinte.

-- Pix ou cartão online: a loja só vê o pedido depois de pago
ALTER TYPE "OrderStatus" ADD VALUE 'AWAITING_PAYMENT';

ALTER TYPE "PaymentMethod" ADD VALUE 'PIX';
ALTER TYPE "PaymentMethod" ADD VALUE 'CARD_ONLINE';
