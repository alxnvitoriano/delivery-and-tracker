import type { Response } from 'express'

// Formato padrão de sucesso: { success: true, data }.
// O de erro ({ success: false, error }) sai do middleware errorHandler.
export const sendSuccess = <T>(res: Response, status: number, data: T): void => {
    res.status(status).json({ success: true, data })
}
