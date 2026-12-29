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
    ITEMS_UNAVAILABLE: 'ITEMS_UNAVAILABLE',
    STORE_CLOSED: 'STORE_CLOSED',
    PRICE_CHANGED: 'PRICE_CHANGED',
    ORDER_STATUS_CONFLICT: 'ORDER_STATUS_CONFLICT',
    ACTIVE_ORDERS: 'ACTIVE_ORDERS',
    DELIVERY_CODE_INVALID: 'DELIVERY_CODE_INVALID',
    DELIVERY_CODE_LOCKED: 'DELIVERY_CODE_LOCKED',
    PAYMENT_REJECTED: 'PAYMENT_REJECTED',
    PAYMENT_UNAVAILABLE: 'PAYMENT_UNAVAILABLE',
    CARD_ATTEMPTS_EXCEEDED: 'CARD_ATTEMPTS_EXCEEDED',
    GEO_UNAVAILABLE: 'GEO_UNAVAILABLE',
    PUSH_UNAVAILABLE: 'PUSH_UNAVAILABLE',
    IMAGE_STORAGE_UNAVAILABLE: 'IMAGE_STORAGE_UNAVAILABLE',
    WEBHOOK_SIGNATURE_INVALID: 'WEBHOOK_SIGNATURE_INVALID',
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
    // details: item do carrinho (cartLineKey) -> o que mudou ("Produto indisponível.")
    itemsUnavailable: (details: ErrorDetails) =>
        new AppError(409, ErrorCode.ITEMS_UNAVAILABLE, 'Alguns itens do carrinho mudaram. Revise o pedido.', details),
    storeClosed: (storeName: string) =>
        new AppError(409, ErrorCode.STORE_CLOSED, `${storeName} está fechada agora. Tente mais tarde.`),
    priceChanged: () =>
        new AppError(409, ErrorCode.PRICE_CHANGED, 'Os preços mudaram desde a revisão. Confira o novo total.'),
    orderStatusConflict: (message = 'O pedido mudou de etapa. Atualize a página.') =>
        new AppError(409, ErrorCode.ORDER_STATUS_CONFLICT, message),
    deliveryCodeInvalid: () => new AppError(400, ErrorCode.DELIVERY_CODE_INVALID, 'Código de entrega incorreto.'),
    deliveryCodeLocked: () =>
        new AppError(
            429,
            ErrorCode.DELIVERY_CODE_LOCKED,
            'Muitas tentativas com o código errado. Tente de novo em alguns minutos.'
        ),
    // cartão recusado: o pedido foi cancelado e o carrinho continua no front
    paymentRejected: (message: string, orderId: string) =>
        new AppError(402, ErrorCode.PAYMENT_REJECTED, message, { orderId }),
    paymentUnavailable: (
        message = 'Não foi possível falar com o Mercado Pago. Nenhum valor foi cobrado. Tente de novo em instantes.'
    ) => new AppError(503, ErrorCode.PAYMENT_UNAVAILABLE, message),
    // busca de CEP, de endereço ou de rota: o serviço de mapas não respondeu
    geoUnavailable: (message = 'O serviço de mapas não respondeu. Tente de novo em instantes.') =>
        new AppError(503, ErrorCode.GEO_UNAVAILABLE, message),
    // sem as chaves VAPID no servidor
    pushUnavailable: () =>
        new AppError(503, ErrorCode.PUSH_UNAVAILABLE, 'As notificações não estão ligadas no servidor.'),
    // sem o armazenamento de fotos configurado, ou ele não respondeu
    imageStorageUnavailable: (message = 'Não foi possível guardar a foto agora. Tente de novo em instantes.') =>
        new AppError(503, ErrorCode.IMAGE_STORAGE_UNAVAILABLE, message),
    webhookSignatureInvalid: () =>
        new AppError(401, ErrorCode.WEBHOOK_SIGNATURE_INVALID, 'Assinatura do webhook inválida.'),
    payloadTooLarge: () => new AppError(413, ErrorCode.PAYLOAD_TOO_LARGE, 'Requisição muito grande.'),
    rateLimited: (message = 'Muitas requisições. Tente novamente mais tarde.') =>
        new AppError(429, ErrorCode.RATE_LIMITED, message),
    // cartões recusados demais: só o cartão fica bloqueado, por um tempo
    cardAttemptsExceeded: () =>
        new AppError(
            429,
            ErrorCode.CARD_ATTEMPTS_EXCEEDED,
            'Muitos pagamentos com cartão foram recusados. Por segurança, o cartão fica bloqueado por até 1 hora. Pague com Pix ou na entrega.'
        ),
    // tarefa agendada chamada sem a senha certa
    checkSecretInvalid: () => new AppError(401, ErrorCode.UNAUTHENTICATED, 'Não autorizado.'),
    // exclusão da conta: um pedido ainda em andamento precisa do contato do cliente
    accountHasActiveOrders: () =>
        new AppError(
            409,
            ErrorCode.ACTIVE_ORDERS,
            'Você tem um pedido em andamento. Espere a entrega (ou cancele o pedido) para excluir a conta.'
        ),
    // lojistas, entregadores e administradores são excluídos pela plataforma
    accountManagedByPlatform: () =>
        new AppError(
            403,
            ErrorCode.FORBIDDEN,
            'Contas de loja, de entregador e de administrador são excluídas pela plataforma. Fale com o suporte.'
        ),
    internal: () => new AppError(500, ErrorCode.INTERNAL_ERROR, 'Erro interno do servidor.'),
}

// Lançado pelo repositório de pedidos quando um produto mudou entre a cotação
// e a gravação (preço, disponibilidade ou visibilidade): nada é gravado.
export class OrderItemChangedError extends Error {
    constructor(readonly productId: string) {
        super(`O produto ${productId} mudou durante a criação do pedido`)
        this.name = 'OrderItemChangedError'
    }
}

// Lançado pelos repositórios quando o banco recusa um e-mail repetido
// (cobre a corrida entre a checagem e o insert).
export class DuplicateEmailError extends Error {
    constructor() {
        super('E-mail já cadastrado')
        this.name = 'DuplicateEmailError'
    }
}
