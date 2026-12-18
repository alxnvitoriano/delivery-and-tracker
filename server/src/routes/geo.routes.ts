import { Router, type RequestHandler } from 'express'
import type { GeoController } from '../controllers/GeoController.js'

interface GeoRouterDeps {
    controller: GeoController
    authenticate: RequestHandler
    // buscas por usuário por minuto: os serviços públicos de mapa pedem uso moderado
    limiter: RequestHandler
}

// Montado em /api/geo. Exige login: quem preenche endereço é o cliente (o dele)
// ou o ADMIN (o da loja).
export const createGeoRouter = ({ controller, authenticate, limiter }: GeoRouterDeps): Router => {
    const router = Router()
    router.use(authenticate, limiter)
    router.get('/cep/:zip', controller.lookupCep)
    router.get('/search', controller.search)
    return router
}
