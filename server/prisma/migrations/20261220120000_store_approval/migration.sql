-- Etapa 3 (cadastro e aprovação de lojas). Só acrescenta: nada é apagado nem
-- reescrito. REJECTED é a inscrição recusada; statusReason guarda o motivo da
-- recusa ou da suspensão e statusChangedAt, a última decisão da plataforma.

-- AlterEnum
ALTER TYPE "StoreStatus" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "statusChangedAt" TIMESTAMP(3),
ADD COLUMN     "statusReason" TEXT NOT NULL DEFAULT '';
