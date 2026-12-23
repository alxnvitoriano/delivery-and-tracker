import type { Request, Response } from 'express'
import { getAuthUser } from '../middlewares/authenticate.js'
import type { ProductService } from '../services/ProductService.js'
import { toPublicProduct } from '../utils/productMapper.js'
import { sendSuccess } from '../utils/response.js'
import {
    validateCreateProduct,
    validateListProductsQuery,
    validateProductId,
    validateUpdateProduct,
} from '../validators/product.validator.js'

export class ProductController {
    constructor(private readonly productService: ProductService) {}

    // GET /api/products?category=&search=&minPrice=&maxPrice=&organic=&available=&onSale=&sort=&page=&limit=
    // Público. includeHidden=true inclui os ocultos: ADMIN (de qualquer loja) ou
    // LOJISTA (só os da loja dele).
    list = async (req: Request, res: Response): Promise<void> => {
        const result = await this.productService.list(validateListProductsQuery(req.query), req.user)
        sendSuccess(res, 200, { ...result, items: result.items.map(toPublicProduct) })
    }

    // GET /api/products/:id (público; oculto só para quem cuida da loja)
    getById = async (req: Request, res: Response): Promise<void> => {
        const product = await this.productService.getById(validateProductId(req.params.id), req.user)
        sendSuccess(res, 200, { product: toPublicProduct(product) })
    }

    // POST /api/products (ADMIN ou LOJISTA)
    create = async (req: Request, res: Response): Promise<void> => {
        const product = await this.productService.create(validateCreateProduct(req.body), getAuthUser(req))
        sendSuccess(res, 201, { product: toPublicProduct(product) })
    }

    // PATCH /api/products/:id (ADMIN ou LOJISTA da loja do produto)
    update = async (req: Request, res: Response): Promise<void> => {
        const id = validateProductId(req.params.id)
        const product = await this.productService.update(id, validateUpdateProduct(req.body), getAuthUser(req))
        sendSuccess(res, 200, { product: toPublicProduct(product) })
    }
}
