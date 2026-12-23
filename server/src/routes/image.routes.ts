import express, { Router, type RequestHandler } from 'express'
import type { ImageController } from '../controllers/ImageController.js'
import { UserRole } from '../enums/UserRole.js'
import { authorize } from '../middlewares/authorize.js'
import { IMAGE_CONTENT_TYPES, IMAGE_MAX_BYTES } from '../validators/image.validator.js'

interface ImageRouterDeps {
    controller: ImageController
    authenticate: RequestHandler
    limiter: RequestHandler
}

// Montado em /api/images. Só quem cuida de loja envia fotos. O arquivo só é lido
// depois do login, do papel e do limite por usuário.
export const createImageRouter = ({ controller, authenticate, limiter }: ImageRouterDeps): Router => {
    const router = Router()
    router.use(authenticate, authorize(UserRole.LOJISTA, UserRole.ADMIN))

    router.get('/status', controller.status)
    router.post('/', limiter, express.raw({ type: IMAGE_CONTENT_TYPES, limit: IMAGE_MAX_BYTES }), controller.upload)

    return router
}
