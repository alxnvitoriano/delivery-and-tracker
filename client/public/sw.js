// Service worker do MucuriFood: só mostra as notificações do painel (pedido
// novo) e abre a página certa no clique. Não guarda o site em cache: cada
// visita busca a versão no ar, como sem service worker.

self.addEventListener('install', () => {
    // a versão nova passa a valer sem esperar todas as abas fecharem
    self.skipWaiting()
})

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim())
})

// o servidor manda { title, body, url, tag } (server/src/services/OrderNotifier.ts)
self.addEventListener('push', (event) => {
    let data = {}
    try {
        data = event.data ? event.data.json() : {}
    } catch {
        data = { body: event.data ? event.data.text() : '' }
    }
    const title = data.title || 'MucuriFood'
    event.waitUntil(
        self.registration.showNotification(title, {
            body: data.body || '',
            tag: data.tag || undefined,
            // mesma tag: substitui a anterior, mas toca de novo
            renotify: Boolean(data.tag),
            icon: '/icons/icon-192.png',
            badge: '/icons/badge-96.png',
            lang: 'pt-BR',
            data: { url: sameOriginPath(data.url) },
        })
    )
})

// só caminhos do próprio site ("/painel/orders"): nada de abrir endereço de fora
function sameOriginPath(url) {
    if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//'))
        return '/'
    return url
}

self.addEventListener('notificationclick', (event) => {
    event.notification.close()
    const target = new URL(
        event.notification.data?.url || '/',
        self.location.origin
    ).href
    event.waitUntil(
        (async () => {
            const windows = await self.clients.matchAll({
                type: 'window',
                includeUncontrolled: true,
            })
            // reaproveita uma aba do site já aberta
            const open = windows.find(
                (client) => new URL(client.url).origin === self.location.origin
            )
            if (open) {
                try {
                    const focused = await open.focus()
                    await focused.navigate(target)
                    return
                } catch {
                    // aba que o service worker não controla: abre outra
                }
            }
            await self.clients.openWindow(target)
        })()
    )
})
