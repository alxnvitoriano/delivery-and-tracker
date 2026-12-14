// Fonte única dos papéis: o enum UserRole do schema do Prisma (prisma/schema.prisma).
// Reexportado aqui para que o restante do código não dependa do caminho do client gerado.
import { UserRole } from '../generated/prisma/enums.js'

export { UserRole }

export const USER_ROLES: readonly UserRole[] = Object.values(UserRole)

export const isUserRole = (value: unknown): value is UserRole =>
    typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value)
