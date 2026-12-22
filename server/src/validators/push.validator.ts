import type { PushSubscriptionData } from '../repositories/PushSubscriptionRepository.js'
import { InputReader } from './InputReader.js'

// Serviços de push dos navegadores (Chrome/Edge/Opera/Samsung, Firefox, Edge
// antigo, Safari). O servidor faz um POST no endpoint de cada aparelho: aceitar
// qualquer endereço deixaria alguém logado usar o servidor para chamar a rede interna.
const PUSH_HOSTS = ['fcm.googleapis.com', 'web.push.apple.com']
const PUSH_HOST_SUFFIXES = ['.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com']

const ENDPOINT_RULE = { max: 2048 }
// chaves do navegador em base64url: p256dh tem 65 bytes (87 caracteres), auth 16 (22)
const P256DH_RULE = { min: 80, max: 100, pattern: /^[A-Za-z0-9_-]+=*$/, patternMessage: 'Chave inválida.' }
const AUTH_RULE = { min: 16, max: 32, pattern: /^[A-Za-z0-9_-]+=*$/, patternMessage: 'Chave inválida.' }

const isPushHost = (host: string): boolean =>
    PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))

function readEndpoint(reader: InputReader): string {
    const endpoint = reader.requiredString('endpoint', ENDPOINT_RULE)
    if (endpoint === '') return endpoint
    let url: URL
    try {
        url = new URL(endpoint)
    } catch {
        reader.invalid('endpoint', 'Endereço de notificação inválido.')
        return endpoint
    }
    if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || !isPushHost(url.hostname)) {
        reader.invalid('endpoint', 'Este navegador usa um serviço de notificação que não é aceito.')
    }
    return endpoint
}

// o corpo é o subscription.toJSON() do navegador
export function validatePushSubscription(input: unknown): PushSubscriptionData {
    const reader = new InputReader(input, ['endpoint', 'expirationTime', 'keys'])
    const endpoint = readEndpoint(reader)
    const keys = reader.optionalObject('keys', ['p256dh', 'auth'], (keysReader) => ({
        p256dh: keysReader.requiredString('p256dh', P256DH_RULE),
        auth: keysReader.requiredString('auth', AUTH_RULE),
    }))
    if (!keys) reader.invalid('keys', 'Campo obrigatório.')
    reader.finish()
    return { endpoint, p256dh: keys?.p256dh ?? '', auth: keys?.auth ?? '' }
}

export function validatePushEndpoint(input: unknown): string {
    const reader = new InputReader(input, ['endpoint'])
    const endpoint = reader.requiredString('endpoint', ENDPOINT_RULE)
    reader.finish()
    return endpoint
}
