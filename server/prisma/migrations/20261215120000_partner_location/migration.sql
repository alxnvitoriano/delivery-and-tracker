-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "partnerLat" DOUBLE PRECISION,
ADD COLUMN     "partnerLng" DOUBLE PRECISION,
ADD COLUMN     "partnerLocatedAt" TIMESTAMP(3);

-- Posição do entregador: as três colunas andam juntas, com coordenadas válidas,
-- e só existem enquanto o pedido está "saiu para entrega".
ALTER TABLE "Order" ADD CONSTRAINT "Order_partnerLocation_valid" CHECK (
    ("partnerLat" IS NULL AND "partnerLng" IS NULL AND "partnerLocatedAt" IS NULL)
    OR (
        "status" = 'OUT_FOR_DELIVERY'
        AND "partnerLat" BETWEEN -90 AND 90
        AND "partnerLng" BETWEEN -180 AND 180
        AND "partnerLocatedAt" IS NOT NULL
    )
);
