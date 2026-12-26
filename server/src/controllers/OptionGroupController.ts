import type { Request, Response } from 'express'
import { getAuthUser } from '../middlewares/authenticate.js'
import type { OptionGroupService } from '../services/OptionGroupService.js'
import { toPanelOptionGroup } from '../utils/productMapper.js'
import { sendSuccess } from '../utils/response.js'
import {
    validateCreateOptionGroup,
    validateListOptionGroupsQuery,
    validateOptionGroupId,
    validateOptionId,
    validateUpdateOptionGroup,
} from '../validators/optionGroup.validator.js'
import { validateAvailability } from '../validators/user.validator.js'

export class OptionGroupController {
    constructor(private readonly optionGroupService: OptionGroupService) {}

    // GET /api/option-groups?storeId=
    list = async (req: Request, res: Response): Promise<void> => {
        const { storeId } = validateListOptionGroupsQuery(req.query)
        const groups = await this.optionGroupService.list(storeId, getAuthUser(req))
        sendSuccess(res, 200, { optionGroups: groups.map(toPanelOptionGroup) })
    }

    // POST /api/option-groups
    create = async (req: Request, res: Response): Promise<void> => {
        const group = await this.optionGroupService.create(validateCreateOptionGroup(req.body), getAuthUser(req))
        sendSuccess(res, 201, { optionGroup: toPanelOptionGroup(group) })
    }

    // PUT /api/option-groups/:id
    update = async (req: Request, res: Response): Promise<void> => {
        const id = validateOptionGroupId(req.params.id)
        const group = await this.optionGroupService.update(id, validateUpdateOptionGroup(req.body), getAuthUser(req))
        sendSuccess(res, 200, { optionGroup: toPanelOptionGroup(group) })
    }

    // PATCH /api/option-groups/:id/options/:optionId
    setOptionAvailability = async (req: Request, res: Response): Promise<void> => {
        const group = await this.optionGroupService.setOptionAvailability(
            validateOptionGroupId(req.params.id),
            validateOptionId(req.params.optionId),
            validateAvailability(req.body).isAvailable,
            getAuthUser(req)
        )
        sendSuccess(res, 200, { optionGroup: toPanelOptionGroup(group) })
    }

    // DELETE /api/option-groups/:id
    delete = async (req: Request, res: Response): Promise<void> => {
        await this.optionGroupService.delete(validateOptionGroupId(req.params.id), getAuthUser(req))
        sendSuccess(res, 200, {})
    }
}
