export const ErrorCode = {
    VALIDATION_ERROR: 'VALIDATION_ERROR',
    INVALID_OPERATION: 'INVALID_OPERATION',
    EMAIL_ALREADY_REGISTERED: 'EMAIL_ALREADY_REGISTERED',
    INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
    UNAUTHENTICATED: 'UNAUTHENTICATED',
    TOKEN_EXPIRED: 'TOKEN_EXPIRED',
    TOKEN_INVALID: 'TOKEN_INVALID',
    TOKEN_REVOKED: 'TOKEN_REVOKED',
    FORBIDDEN: 'FORBIDDEN',
    USER_INACTIVE: 'USER_INACTIVE',
    ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
    RESET_TOKEN_INVALID: 'RESET_TOKEN_INVALID',
    RESET_TOKEN_EXPIRED: 'RESET_TOKEN_EXPIRED',
    RESET_TOKEN_USED: 'RESET_TOKEN_USED',
    NOT_FOUND: 'NOT_FOUND',
    PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
    RATE_LIMITED: 'RATE_LIMITED',
    INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode]

// campo -> mensagem
export type ErrorDetails = Record<string, string>

// Erro esperado da aplicação: o handler central transforma em resposta HTTP padronizada.
export class AppError extends Error {
    readonly statusCode: number
    readonly code: ErrorCode
    readonly details?: ErrorDetails

    constructor(statusCode: number, code: ErrorCode, message: string, details?: ErrorDetails) {
        super(message)
        this.name = 'AppError'
        this.statusCode = statusCode
        this.code = code
        this.details = details
    }
}

// Mensagens padronizadas. As de credenciais são genéricas de propósito:
// não revelam se o e-mail existe nem qual campo estava errado.
export const Errors = {
    validation: (details: ErrorDetails, message = 'Dados inválidos.') =>
        new AppError(400, ErrorCode.VALIDATION_ERROR, message, details),
    invalidOperation: (message: string) => new AppError(400, ErrorCode.INVALID_OPERATION, message),
    emailAlreadyRegistered: () =>
        new AppError(409, ErrorCode.EMAIL_ALREADY_REGISTERED, 'Este e-mail já está cadastrado.'),
    invalidCredentials: () => new AppError(401, ErrorCode.INVALID_CREDENTIALS, 'E-mail ou senha inválidos.'),
    unauthenticated: () => new AppError(401, ErrorCode.UNAUTHENTICATED, 'Autenticação necessária.'),
    tokenExpired: () => new AppError(401, ErrorCode.TOKEN_EXPIRED, 'Token expirado.'),
    tokenInvalid: () => new AppError(401, ErrorCode.TOKEN_INVALID, 'Token inválido.'),
    tokenRevoked: () =>
        new AppError(401, ErrorCode.TOKEN_REVOKED, 'Sessão encerrada. Faça login novamente.'),
    forbidden: () =>
        new AppError(403, ErrorCode.FORBIDDEN, 'Você não tem permissão para acessar este recurso.'),
    userInactive: () => new AppError(403, ErrorCode.USER_INACTIVE, 'Esta conta está desativada.'),
    accountLocked: () =>
        new AppError(
            429,
            ErrorCode.ACCOUNT_LOCKED,
            'Muitas tentativas de login sem sucesso. Tente novamente em alguns minutos.'
        ),
    resetTokenInvalid: () =>
        new AppError(400, ErrorCode.RESET_TOKEN_INVALID, 'Link de redefinição de senha inválido.'),
    resetTokenExpired: () =>
        new AppError(400, ErrorCode.RESET_TOKEN_EXPIRED, 'Link de redefinição de senha expirado. Solicite outro.'),
    resetTokenUsed: () =>
        new AppError(400, ErrorCode.RESET_TOKEN_USED, 'Este link de redefinição de senha já foi utilizado.'),
    notFound: (message: string) => new AppError(404, ErrorCode.NOT_FOUND, message),
    payloadTooLarge: () => new AppError(413, ErrorCode.PAYLOAD_TOO_LARGE, 'Requisição muito grande.'),
    rateLimited: () =>
        new AppError(429, ErrorCode.RATE_LIMITED, 'Muitas requisições. Tente novamente mais tarde.'),
    internal: () => new AppError(500, ErrorCode.INTERNAL_ERROR, 'Erro interno do servidor.'),
}

// Lançado pelos repositórios quando o banco recusa um e-mail repetido
// (cobre a corrida entre a checagem e o insert).
export class DuplicateEmailError extends Error {
    constructor() {
        super('E-mail já cadastrado')
        this.name = 'DuplicateEmailError'
    }
}
