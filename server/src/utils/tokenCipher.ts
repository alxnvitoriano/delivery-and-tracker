import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'
const IV_BYTES = 12
const TAG_BYTES = 16

const deriveKey = (secret: string, purpose: string): Buffer =>
    Buffer.from(hkdfSync('sha256', secret, '', `mucurifood:${purpose}`, 32))

// Cifra os tokens das contas das lojas: eles movimentam dinheiro, e quem ler só
// o banco não consegue usá-los. O contexto (loja e conta) entra na conferência:
// um token copiado para a linha de outra loja não abre.
export class TokenCipher {
    private readonly key: Buffer

    constructor(secret: string) {
        this.key = deriveKey(secret, 'payment-account-tokens')
    }

    encrypt(plain: string, context: string): string {
        const iv = randomBytes(IV_BYTES)
        const cipher = createCipheriv(ALGORITHM, this.key, iv).setAAD(Buffer.from(context))
        const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
        return `v1.${Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url')}`
    }

    // lança erro se o texto foi alterado ou cifrado com outra chave ou contexto
    decrypt(encrypted: string, context: string): string {
        const [version, payload] = encrypted.split('.')
        if (version !== 'v1' || !payload) throw new Error('Token cifrado em formato desconhecido')
        const bytes = Buffer.from(payload, 'base64url')
        const decipher = createDecipheriv(ALGORITHM, this.key, bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES })
            .setAAD(Buffer.from(context))
            .setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES))
        return Buffer.concat([decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8')
    }
}

export interface ConnectState {
    storeId: string
    // quem começou a conexão: só ele pode terminar
    userId: string
}

// O "state" do OAuth: vai com a loja até o Mercado Pago e volta. Assinado e com
// prazo, impede que alguém faça um lojista terminar, sem perceber, a conexão de
// uma conta que não é dele.
export class ConnectStateSigner {
    private readonly key: Buffer

    constructor(secret: string) {
        this.key = deriveKey(secret, 'payment-account-state')
    }

    sign({ storeId, userId }: ConnectState, expiresAt: Date): string {
        const nonce = randomBytes(12).toString('base64url')
        const payload = Buffer.from(JSON.stringify([storeId, userId, expiresAt.getTime(), nonce])).toString('base64url')
        return `${payload}.${this.signature(payload)}`
    }

    // null: alterado, de outra origem ou vencido
    verify(state: string, now: Date): ConnectState | null {
        const [payload = '', signature = ''] = state.split('.')
        const expected = Buffer.from(this.signature(payload))
        const received = Buffer.from(signature)
        if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null
        const [storeId, userId, expiresAt] = JSON.parse(Buffer.from(payload, 'base64url').toString()) as [string, string, number]
        return now.getTime() <= expiresAt ? { storeId, userId } : null
    }

    private signature(payload: string): string {
        return createHmac('sha256', this.key).update(payload).digest('base64url')
    }
}
