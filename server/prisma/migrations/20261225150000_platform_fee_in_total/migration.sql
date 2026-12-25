-- A taxa de serviço é paga pelo cliente: entra no total do pedido.
-- Só troca a regra do total, sem mexer nos dados. Os pedidos com taxa 0 (os que já
-- existem e os da versão anterior da API) continuam válidos.
ALTER TABLE "Order"
    DROP CONSTRAINT "Order_total_matches",
    ADD CONSTRAINT "Order_total_matches"
        CHECK ("totalCents" = "subtotalCents" + "deliveryFeeCents" + "platformFeeCents");
