-- A categoria passa a ser da loja (restaurantes, lanchonetes, acaiterias). O
-- padrão vale para as lojas que já existem e para as criadas pela versão
-- anterior da API, enquanto o deploy novo não entra no ar.
ALTER TABLE "Store" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'lanchonetes';

-- A coluna do produto deixa de ser usada. Ela fica no banco, com os dados
-- antigos, até uma migration futura: a versão anterior da API ainda a lê.
ALTER TABLE "Product" ALTER COLUMN "category" SET DEFAULT '';
