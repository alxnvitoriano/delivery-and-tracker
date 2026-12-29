import type { MercadoPagoConfig } from '../config/env.js'
import { GatewayError, type SellerAuthGateway, type SellerCredentials } from '../types/payment.js'
import { text, type Json, type MercadoPagoClient } from './MercadoPagoClient.js'

type OAuthConfig = Pick<MercadoPagoConfig, 'authUrl' | 'clientId' | 'clientSecret' | 'testMode'>

// Autorização das lojas (OAuth, authorization code). O dono da conta entra no
// Mercado Pago e autoriza; o código que volta vira o token usado nas cobranças.
// https://www.mercadopago.com.br/developers/pt/docs/security/oauth/creation
export class MercadoPagoOAuth implements SellerAuthGateway {
    constructor(
        private readonly client: MercadoPagoClient,
        private readonly config: OAuthConfig
    ) {}

    authorizationUrl({ state, redirectUri }: { state: string; redirectUri: string }): string {
        const query = new URLSearchParams({
            client_id: this.config.clientId,
            response_type: 'code',
            platform_id: 'mp',
            state,
            redirect_uri: redirectUri,
        })
        return `${this.config.authUrl}/authorization?${query}`
    }

    exchangeCode({ code, redirectUri }: { code: string; redirectUri: string }) {
        return this.token({
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirectUri,
            // só fora de produção: devolve credenciais que não movimentam dinheiro
            ...(this.config.testMode ? { test_token: 'true' } : {}),
        })
    }

    refresh(refreshToken: string) {
        return this.token({ grant_type: 'refresh_token', refresh_token: refreshToken })
    }

    // a API recusa parâmetro que não conhece: só vai o documentado
    private async token(params: Record<string, string>): Promise<SellerCredentials> {
        const { clientId, clientSecret } = this.config
        return toCredentials(
            await this.client.send('POST', '/oauth/token', {
                body: { client_id: clientId, client_secret: clientSecret, ...params },
            })
        )
    }
}

function toCredentials(json: Json): SellerCredentials {
    const accessToken = text(json.access_token)
    const providerUserId = text(json.user_id)
    const expiresInSeconds = Number(json.expires_in)
    if (!accessToken || !providerUserId || !(expiresInSeconds > 0)) {
        throw new GatewayError('Resposta do Mercado Pago sem as credenciais da loja', 502, 'invalid_response')
    }
    return {
        providerUserId,
        accessToken,
        refreshToken: text(json.refresh_token) || null,
        expiresInSeconds,
        liveMode: json.live_mode !== false,
    }
}
