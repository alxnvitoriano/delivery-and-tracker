import path from 'node:path'
import express, { Router } from 'express'
import { Errors } from '../errors/AppError.js'

// Em produção o mesmo serviço entrega o front (o build do Vite): front e API
// na mesma origem, sem CORS e com o cookie de sessão SameSite=strict.
// Fica depois das rotas /api, que nunca caem aqui.
export const createClientApp = (distDir: string): Router => {
    const router = Router()
    const indexFile = path.join(distDir, 'index.html')

    // arquivos com hash no nome: o conteúdo nunca muda, cache de 1 ano
    router.use('/assets', express.static(path.join(distDir, 'assets'), { immutable: true, maxAge: '1y', index: false }))
    // asset que não existe é 404, não a página do app (um JS antigo viraria HTML)
    router.use('/assets', (_req, _res, next) => next(Errors.notFound('Arquivo não encontrado.')))

    // demais arquivos da pasta public do Vite (ícone, imagens soltas)
    router.use(express.static(distDir, { index: false, maxAge: '1h' }))

    // rotas do React Router (/orders/123, /admin...): sempre o index.html, sem
    // cache, para um deploy novo valer na próxima visita
    router.use((req, res, next) => {
        const isPage = (req.method === 'GET' || req.method === 'HEAD') && !/^\/api(\/|$)/.test(req.path)
        if (!isPage) {
            next()
            return
        }
        res.set('Cache-Control', 'no-cache')
        res.sendFile(indexFile)
    })

    return router
}
