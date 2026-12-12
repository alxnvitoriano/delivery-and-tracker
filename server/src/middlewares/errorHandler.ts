import type { ErrorRequestHandler, RequestHandler } from 'express'
import { AppError, Errors } from '../errors/AppError.js'

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
    next(Errors.notFound('Rota não encontrada.'))
}

// Formato padrão de erro: { success: false, error: { code, message, details? } }.
// Erros inesperados viram 500 genérico: a mensagem e a stack ficam só no log.
export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (res.headersSent) {
        next(error)
        return
    }

    const appError = toAppError(error)
    if (appError.statusCode >= 500) console.error(error)

    res.status(appError.statusCode).json({
        success: false,
        error: {
            code: appError.code,
            message: appError.message,
            ...(appError.details ? { details: appError.details } : {}),
        },
    })
}

function toAppError(error: unknown): AppError {
    if (error instanceof AppError) return error

    // erros do express.json(): JSON malformado ou corpo grande demais
    if (isBodyParserError(error)) {
        if (error.type === 'entity.too.large') return Errors.payloadTooLarge()
        return Errors.validation({ body: 'JSON malformado.' }, 'Corpo da requisição inválido.')
    }
    return Errors.internal()
}

function isBodyParserError(error: unknown): error is { type: string; status: number } {
    return (
        typeof error === 'object' &&
        error !== null &&
        'type' in error &&
        typeof error.type === 'string' &&
        'status' in error &&
        typeof error.status === 'number' &&
        error.status < 500
    )
}
