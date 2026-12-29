import { Errors } from '../errors/AppError.js'
import type { Address } from '../generated/prisma/client.js'
import type { AddressRepository } from '../repositories/AddressRepository.js'
import { deliveryAreaProblem } from '../utils/deliveryArea.js'
import {
    ADDRESS_NOT_FOUND_MESSAGE,
    LOCATION_REQUIRED_MESSAGE,
    type CreateAddressInput,
    type UpdateAddressInput,
} from '../validators/address.validator.js'

export const MAX_ADDRESSES_PER_USER = 10

// Endereços do próprio cliente: o userId vem sempre do token. Endereço de
// outra pessoa responde como inexistente.
export class AddressService {
    constructor(private readonly addresses: AddressRepository) {}

    list(userId: string): Promise<Address[]> {
        return this.addresses.listByUser(userId)
    }

    async create(userId: string, { isDefault, ...data }: CreateAddressInput): Promise<Address> {
        assertDeliverable(data)
        const address = await this.addresses.create(userId, data, { isDefault, limit: MAX_ADDRESSES_PER_USER })
        if (!address) {
            throw Errors.invalidOperation(
                `Você pode salvar até ${MAX_ADDRESSES_PER_USER} endereços. Apague um para cadastrar outro.`
            )
        }
        return address
    }

    async update(userId: string, id: string, { isDefault, ...data }: UpdateAddressInput): Promise<Address> {
        // editar o endereço (não só marcar o padrão) exige o ponto no mapa: os
        // endereços antigos, de antes da busca, podem estar sem
        const editsAddress = Object.values(data).some((value) => value !== undefined)
        if (isDefault === false || editsAddress) {
            const current = await this.addresses.findOwned(id, userId)
            if (!current) throw Errors.notFound(ADDRESS_NOT_FOUND_MESSAGE)
            // sempre há um padrão: ele só muda quando outro endereço é marcado
            if (isDefault === false && current.isDefault) {
                throw Errors.validation({ isDefault: 'Para trocar o endereço padrão, marque outro como padrão.' })
            }
            if (editsAddress) {
                const edited = {
                    city: data.city ?? current.city,
                    state: data.state ?? current.state,
                    lat: data.lat ?? current.lat,
                    lng: data.lng ?? current.lng,
                }
                if (edited.lat === null || edited.lng === null) {
                    throw Errors.validation({ lat: LOCATION_REQUIRED_MESSAGE })
                }
                assertDeliverable(edited)
            }
        }
        const address = await this.addresses.update(id, userId, data, isDefault === true)
        if (!address) throw Errors.notFound(ADDRESS_NOT_FOUND_MESSAGE)
        return address
    }

    async delete(userId: string, id: string): Promise<void> {
        const deleted = await this.addresses.delete(id, userId)
        if (!deleted) throw Errors.notFound(ADDRESS_NOT_FOUND_MESSAGE)
    }
}

// não adianta guardar um endereço aonde nenhuma loja entrega
function assertDeliverable(address: Parameters<typeof deliveryAreaProblem>[0]): void {
    const problem = deliveryAreaProblem(address)
    if (problem) throw Errors.validation(problem)
}
