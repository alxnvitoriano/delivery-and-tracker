-- O entregador passa a se cadastrar sozinho e a loja confere antes de ele receber
-- pedidos. Só acrescenta: quem já estava cadastrado continua aprovado (o padrão da
-- coluna status), sem documentos, e pode completar os dados depois.

-- CreateEnum
CREATE TYPE "PartnerStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "DeliveryPartner" ADD COLUMN     "cnh" TEXT,
ADD COLUMN     "cpf" TEXT,
ADD COLUMN     "plate" TEXT,
ADD COLUMN     "status" "PartnerStatus" NOT NULL DEFAULT 'APPROVED',
ADD COLUMN     "statusChangedAt" TIMESTAMP(3),
ADD COLUMN     "statusReason" TEXT NOT NULL DEFAULT '';
