import type { Request, Response } from 'express'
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

    // GET /api/products?category=&search=&minPrice=&maxPrice=&organic=&inStock=&onSale=&sort=&page=&limit=
    // Público. includeHidden=true (só ADMIN) inclui os produtos ocultos.
    list = async (req: Request, res: Response): Promise<void> => {
        const result = await this.productService.list(validateListProductsQuery(req.query), req.user)
        sendSuccess(res, 200, { ...result, items: result.items.map(toPublicProduct) })
    }

    // GET /api/products/:id (público; oculto só para ADMIN)
    getById = async (req: Request, res: Response): Promise<void> => {
        const product = await this.productService.getById(validateProductId(req.params.id), req.user)
        sendSuccess(res, 200, { product: toPublicProduct(product) })
    }

    // POST /api/products (ADMIN)
    create = async (req: Request, res: Response): Promise<void> => {
        const product = await this.productService.create(validateCreateProduct(req.body))
        sendSuccess(res, 201, { product: toPublicProduct(product) })
    }

    // PATCH /api/products/:id (ADMIN)
    update = async (req: Request, res: Response): Promise<void> => {
        const id = validateProductId(req.params.id)
        const product = await this.productService.update(id, validateUpdateProduct(req.body))
        sendSuccess(res, 200, { product: toPublicProduct(product) })
    }
}
