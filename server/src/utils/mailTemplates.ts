import { PaymentMethod } from '../enums/OrderStatus.js'
import type {
    OrderMail,
    OrderUpdateMail,
    PartnerUpdateMail,
    PasswordResetMail,
    StoreUpdateMail,
} from '../services/MailService.js'
import { formatReais } from './pricing.js'

export interface RenderedMail {
    subject: string
    html: string
    text: string
}

const BRAND = 'MucuriFood'
const GREEN = '#1b3022'
const ORANGE = '#f97316'
const MUTED = '#6b7280'
const CREAM = '#faf7f2'
const BORDER = '#e5e7eb'

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
    [PaymentMethod.PIX]: 'Pix',
    [PaymentMethod.CARD_ONLINE]: 'Cartão de crédito',
    [PaymentMethod.CASH]: 'Dinheiro na entrega',
    [PaymentMethod.CARD_ON_DELIVERY]: 'Cartão na entrega',
}

const isPaidOnline = (method: PaymentMethod): boolean =>
    method === PaymentMethod.PIX || method === PaymentMethod.CARD_ONLINE

const money = (cents: number): string => `R$ ${formatReais(cents)}`

// tudo o que vem do cliente ou da loja passa por aqui antes de entrar no HTML
export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

const firstName = (name: string): string => name.trim().split(/\s+/)[0] || name

export function renderPasswordReset(mail: PasswordResetMail): RenderedMail {
    const name = firstName(mail.to.name)
    const subject = `Redefinir sua senha do ${BRAND}`
    const text = [
        `Olá, ${name}!`,
        '',
        `Recebemos um pedido para criar uma senha nova para a sua conta. Use o link abaixo (vale por ${mail.expiresInMinutes} minutos):`,
        mail.resetUrl,
        '',
        'Se não foi você, ignore este e-mail: sua senha continua a mesma.',
    ].join('\n')
    const body = [
        heading(`Olá, ${escapeHtml(name)}!`),
        paragraph('Recebemos um pedido para criar uma senha nova para a sua conta.'),
        button('Criar senha nova', mail.resetUrl),
        paragraph(`O link vale por ${mail.expiresInMinutes} minutos e só pode ser usado uma vez.`, MUTED),
        paragraph('Se não foi você, ignore este e-mail: sua senha continua a mesma.', MUTED),
    ].join('')
    return { subject, text, html: layout(subject, body) }
}

export function renderOrderUpdate(mail: OrderUpdateMail): RenderedMail {
    switch (mail.kind) {
        case 'received':
            return renderReceived(mail)
        case 'out_for_delivery':
            return renderOutForDelivery(mail)
        case 'cancelled':
            return renderCancelled(mail)
        case 'new_order':
            return renderNewOrder(mail)
    }
}

// Avisos da loja: inscrição nova (para a plataforma) e as decisões sobre ela
// (para os lojistas)
export function renderStoreUpdate(mail: StoreUpdateMail): RenderedMail {
    const store = mail.store.name
    const name = firstName(mail.to.name)
    const reasonLines = mail.reason ? ['', `Motivo: ${mail.reason}`] : []
    const reasonHtml = mail.reason ? notice(`<strong>Motivo:</strong> ${escapeHtml(mail.reason)}`) : ''
    const greeting = heading(`Olá, ${escapeHtml(name)}!`)

    switch (mail.kind) {
        case 'signup': {
            const subject = `Nova loja para aprovar: ${store}`
            const contact: [string, string][] = [
                ['Loja', store],
                ['Telefone da loja', mail.store.phone || 'não informado'],
                ['Responsável', mail.owner?.name ?? ''],
                ['Telefone do responsável', mail.owner?.phone || 'não informado'],
            ]
            const text = [
                `Olá, ${name}!`,
                '',
                `A loja ${store} se inscreveu no ${BRAND} e espera a aprovação.`,
                ...contact.map(([label, value]) => `${label}: ${value}`),
                '',
                `Analise a inscrição: ${mail.url}`,
            ].join('\n')
            const body = [
                greeting,
                paragraph(`A loja <strong>${escapeHtml(store)}</strong> se inscreveu e espera a aprovação.`),
                details(contact),
                button('Analisar a inscrição', mail.url),
                paragraph('Ela só aparece na vitrine depois que você aprovar.', MUTED),
            ].join('')
            return { subject, text, html: layout(subject, body) }
        }
        case 'approved':
        case 'reactivated': {
            const approved = mail.kind === 'approved'
            const subject = approved ? `${store} foi aprovada!` : `${store} voltou para a vitrine`
            const lead = approved
                ? `A loja ${store} foi aprovada e já aparece na vitrine do ${BRAND}.`
                : `A loja ${store} voltou para a vitrine do ${BRAND}.`
            const text = [
                `Olá, ${name}!`,
                '',
                lead,
                'Quando quiser receber pedidos, abra a loja no painel.',
                '',
                `Painel da loja: ${mail.url}`,
            ].join('\n')
            const body = [
                greeting,
                paragraph(escapeHtml(lead)),
                paragraph('Quando quiser receber pedidos, abra a loja no painel.'),
                button('Abrir o painel', mail.url),
            ].join('')
            return { subject, text, html: layout(subject, body) }
        }
        case 'rejected': {
            const subject = `Sobre a inscrição de ${store}`
            const lead = `A inscrição da loja ${store} não foi aprovada.`
            const text = [
                `Olá, ${name}!`,
                '',
                lead,
                ...reasonLines,
                '',
                'Se tiver dúvidas, fale com a plataforma.',
                `Painel da loja: ${mail.url}`,
            ].join('\n')
            const body = [
                greeting,
                paragraph(escapeHtml(lead)),
                reasonHtml,
                paragraph('Se tiver dúvidas, fale com a plataforma.', MUTED),
            ].join('')
            return { subject, text, html: layout(subject, body) }
        }
        case 'suspended': {
            const subject = `${store} saiu da vitrine`
            const lead = `A loja ${store} foi tirada da vitrine pela plataforma e não recebe pedidos novos. Os pedidos em andamento continuam.`
            const text = [
                `Olá, ${name}!`,
                '',
                lead,
                ...reasonLines,
                '',
                'Se tiver dúvidas, fale com a plataforma.',
                `Painel da loja: ${mail.url}`,
            ].join('\n')
            const body = [
                greeting,
                paragraph(escapeHtml(lead)),
                reasonHtml,
                button('Abrir o painel', mail.url),
                paragraph('Se tiver dúvidas, fale com a plataforma.', MUTED),
            ].join('')
            return { subject, text, html: layout(subject, body) }
        }
    }
}

export function renderPartnerUpdate(mail: PartnerUpdateMail): RenderedMail {
    const store = mail.store.name
    const name = firstName(mail.to.name)
    const greeting = heading(`Olá, ${escapeHtml(name)}!`)

    switch (mail.kind) {
        case 'signup':
        case 'resubmitted': {
            const partner = mail.partner?.name ?? ''
            const isNew = mail.kind === 'signup'
            const subject = isNew ? `Novo entregador para aprovar: ${partner}` : `${partner} corrigiu o cadastro de entregador`
            const lead = isNew
                ? `${partner} se cadastrou para entregar pela loja ${store} e espera a aprovação.`
                : `${partner} mudou os dados do cadastro de entregador da loja ${store} e espera a aprovação.`
            const contact: [string, string][] = [
                ['Nome', partner],
                ['Telefone', mail.partner?.phone || 'não informado'],
                ['Veículo', mail.partner?.vehicle ?? ''],
            ]
            const advice = 'Confira os documentos pessoalmente antes de aprovar. Até lá, ele não recebe pedidos.'
            const text = [
                `Olá, ${name}!`,
                '',
                lead,
                ...contact.map(([label, value]) => `${label}: ${value}`),
                '',
                advice,
                '',
                `Analise o cadastro: ${mail.url}`,
            ].join('\n')
            const body = [
                greeting,
                paragraph(escapeHtml(lead)),
                details(contact),
                button('Analisar o cadastro', mail.url),
                paragraph(advice, MUTED),
            ].join('')
            return { subject, text, html: layout(subject, body) }
        }
        case 'approved': {
            const subject = 'Seu cadastro de entregador foi aprovado!'
            const lead = `A loja ${store} aprovou o seu cadastro de entregador.`
            const next = 'Entre no app e fique disponível para a loja passar pedidos para você.'
            const text = [`Olá, ${name}!`, '', lead, next, '', `Abrir o app: ${mail.url}`].join('\n')
            const body = [
                greeting,
                paragraph(escapeHtml(lead)),
                paragraph(next),
                button('Abrir o app', mail.url),
            ].join('')
            return { subject, text, html: layout(subject, body) }
        }
        case 'rejected': {
            const subject = 'Sobre o seu cadastro de entregador'
            const lead = `A loja ${store} não aprovou o seu cadastro de entregador.`
            const next = 'Você pode corrigir os dados e enviar de novo pelo app.'
            const text = [
                `Olá, ${name}!`,
                '',
                lead,
                ...(mail.reason ? ['', `Motivo: ${mail.reason}`] : []),
                '',
                next,
                `Corrigir o cadastro: ${mail.url}`,
            ].join('\n')
            const body = [
                greeting,
                paragraph(escapeHtml(lead)),
                mail.reason ? notice(`<strong>Motivo:</strong> ${escapeHtml(mail.reason)}`) : '',
                paragraph(next),
                button('Corrigir o cadastro', mail.url),
            ].join('')
            return { subject, text, html: layout(subject, body) }
        }
    }
}

function renderReceived({ to, order }: OrderUpdateMail): RenderedMail {
    const store = order.store.name
    const subject = `Pedido ${order.number} recebido em ${store}`
    const intro = isPaidOnline(order.paymentMethod)
        ? `Seu pagamento com ${PAYMENT_LABELS[order.paymentMethod].toLowerCase()} foi aprovado e ${store} já recebeu o pedido.`
        : `${store} já recebeu o seu pedido e vai prepará-lo em breve.`
    const text = [
        `Olá, ${firstName(to.name)}!`,
        '',
        intro,
        '',
        ...itemsText(order),
        `Pagamento: ${paymentText(order)}`,
        `Entrega em: ${order.address}`,
        `Loja: ${storeContact(order)}`,
        '',
        `Acompanhe o pedido: ${order.url}`,
    ].join('\n')
    const body = [
        heading('Recebemos seu pedido!'),
        paragraph(`Olá, ${escapeHtml(firstName(to.name))}! ${escapeHtml(intro)}`),
        itemsTable(order),
        details([
            ['Pagamento', paymentText(order)],
            ['Entrega em', order.address],
            ['Loja', storeContact(order)],
        ]),
        button('Acompanhar pedido', order.url),
    ].join('')
    return { subject, text, html: layout(subject, body, order.number) }
}

function renderOutForDelivery({ to, order }: OrderUpdateMail): RenderedMail {
    const subject = `Pedido ${order.number} saiu para entrega`
    const who = order.partnerName ? `${firstName(order.partnerName)} está levando o seu pedido.` : 'O seu pedido está a caminho.'
    const payment = payOnDeliveryText(order)
    const code = order.deliveryCode
    const text = [
        `Olá, ${firstName(to.name)}!`,
        '',
        who,
        ...(code ? [`Código de entrega: ${code} (informe ao entregador quando ele chegar).`] : []),
        payment,
        '',
        `Acompanhe no mapa: ${order.url}`,
    ].join('\n')
    const body = [
        heading('Seu pedido está a caminho'),
        paragraph(`Olá, ${escapeHtml(firstName(to.name))}! ${escapeHtml(who)}`),
        code ? codeBox(code) : '',
        paragraph(escapeHtml(payment)),
        button('Acompanhar no mapa', order.url),
    ].join('')
    return { subject, text, html: layout(subject, body, order.number) }
}

function renderCancelled({ to, order }: OrderUpdateMail): RenderedMail {
    const subject = `Pedido ${order.number} cancelado`
    const intro =
        order.cancelledBy === 'store'
            ? `${order.store.name} cancelou o seu pedido.`
            : `Seu pedido em ${order.store.name} foi cancelado, como você pediu.`
    const reason = order.cancelledBy === 'store' && order.cancelReason ? `Motivo: ${order.cancelReason}` : null
    const refund = refundText(order)
    const text = [
        `Olá, ${firstName(to.name)}!`,
        '',
        intro,
        ...(reason ? [reason] : []),
        ...(refund ? ['', refund] : []),
        '',
        ...itemsText(order),
        `Detalhes: ${order.url}`,
    ].join('\n')
    const body = [
        heading('Pedido cancelado'),
        paragraph(`Olá, ${escapeHtml(firstName(to.name))}! ${escapeHtml(intro)}`),
        reason ? paragraph(escapeHtml(reason), MUTED) : '',
        refund ? notice(escapeHtml(refund)) : '',
        itemsTable(order),
        button('Ver pedido', order.url),
    ].join('')
    return { subject, text, html: layout(subject, body, order.number) }
}

// "Burguer do Zé, telefone (73) 99999-0000"; sem telefone, só o nome
function storeContact(order: OrderMail): string {
    return order.store.phone ? `${order.store.name}, telefone ${order.store.phone}` : order.store.name
}

// Para quem cuida da loja: chegou um pedido para confirmar no painel
function renderNewOrder({ to, order }: OrderUpdateMail): RenderedMail {
    const store = order.store.name
    const subject = `Pedido novo ${order.number} em ${store}`
    const customer = firstName(order.customerName)
    const lead = `${customer} fez um pedido de ${money(order.totalCents)} em ${store}. Confirme no painel para começar a preparar.`
    const text = [
        `Olá, ${firstName(to.name)}!`,
        '',
        lead,
        '',
        ...itemsText(order),
        `Pagamento: ${paymentText(order)}`,
        `Entrega em: ${order.address}`,
        '',
        `Abra os pedidos: ${order.url}`,
    ].join('\n')
    const body = [
        heading('Pedido novo!'),
        paragraph(`Olá, ${escapeHtml(firstName(to.name))}! ${escapeHtml(lead)}`),
        itemsTable(order),
        details([
            ['Pagamento', paymentText(order)],
            ['Entrega em', order.address],
        ]),
        button('Abrir os pedidos', order.url),
    ].join('')
    return { subject, text, html: layout(subject, body, order.number) }
}

function paymentText(order: OrderMail): string {
    const label = PAYMENT_LABELS[order.paymentMethod]
    if (isPaidOnline(order.paymentMethod)) return `${label} (pago)`
    if (order.paymentMethod === PaymentMethod.CASH && order.changeForCents !== null) {
        return `${label}, troco para ${money(order.changeForCents)}`
    }
    return label
}

// o que o cliente precisa ter em mãos quando o entregador chegar
function payOnDeliveryText(order: OrderMail): string {
    if (isPaidOnline(order.paymentMethod)) return 'O pedido já está pago: não há nada a pagar na entrega.'
    if (order.paymentMethod === PaymentMethod.CARD_ON_DELIVERY) return 'Pague com cartão na entrega: o entregador leva a maquininha.'
    return order.changeForCents === null
        ? 'Pague em dinheiro na entrega.'
        : `Pague em dinheiro na entrega: o entregador leva troco para ${money(order.changeForCents)}.`
}

function refundText(order: OrderMail): string | null {
    const how = order.paymentMethod === PaymentMethod.PIX ? 'para a conta que pagou o Pix' : 'no mesmo cartão'
    if (order.refund === 'done') {
        const bankNote = order.paymentMethod === PaymentMethod.CARD_ONLINE ? ' O prazo para aparecer na fatura depende do banco.' : ''
        return `Devolvemos ${money(order.totalCents)} ${how}, pelo Mercado Pago.${bankNote}`
    }
    if (order.refund === 'pending') {
        return `Vamos devolver ${money(order.totalCents)} ${how}, pelo Mercado Pago. A loja já está cuidando disso.`
    }
    return null
}

function itemsText(order: OrderMail): string[] {
    return [
        ...order.items.flatMap((item) => [
            `${item.quantity}× ${item.name} (${item.unit}): ${money(item.totalCents)}`,
            ...item.options.map((line) => `   ${line}`),
        ]),
        `Entrega: ${order.deliveryFeeCents === 0 ? 'grátis' : money(order.deliveryFeeCents)}`,
        // pedidos de antes da taxa não têm essa linha
        ...(order.platformFeeCents > 0 ? [`Taxa de serviço: ${money(order.platformFeeCents)}`] : []),
        `Total: ${money(order.totalCents)}`,
        '',
    ]
}

// ----- blocos de HTML (tabelas e estilos inline: é o que os clientes de e-mail entendem)

function layout(title: string, body: string, orderNumber?: string): string {
    const badge = orderNumber
        ? `<span style="float:right;font-size:14px;font-weight:normal;color:#d1d5db;">Pedido ${escapeHtml(orderNumber)}</span>`
        : ''
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:${CREAM};font-family:Arial,Helvetica,sans-serif;color:${GREEN};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM};padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${BORDER};border-radius:12px;overflow:hidden;">
<tr><td style="background:${GREEN};padding:18px 24px;color:#ffffff;font-size:20px;font-weight:bold;">${BRAND}${badge}</td></tr>
<tr><td style="padding:24px;">${body}</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid ${BORDER};font-size:12px;color:${MUTED};">Você recebeu este e-mail porque tem uma conta no ${BRAND}.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
}

function heading(html: string): string {
    return `<h1 style="margin:0 0 12px;font-size:22px;color:${GREEN};">${html}</h1>`
}

function paragraph(html: string, color = GREEN): string {
    return `<p style="margin:0 0 14px;font-size:15px;line-height:1.5;color:${color};">${html}</p>`
}

function button(label: string, url: string): string {
    return `<p style="margin:20px 0;"><a href="${escapeHtml(url)}" style="display:inline-block;background:${ORANGE};color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;">${escapeHtml(label)}</a></p>`
}

function notice(html: string): string {
    return `<p style="margin:0 0 16px;padding:12px 14px;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;font-size:14px;line-height:1.5;color:${GREEN};">${html}</p>`
}

function codeBox(code: string): string {
    return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 16px;"><tr><td style="padding:12px 18px;background:${CREAM};border:1px dashed ${GREEN};border-radius:8px;">
<div style="font-size:12px;color:${MUTED};">Código de entrega: informe ao entregador quando ele chegar</div>
<div style="font-size:26px;font-weight:bold;letter-spacing:6px;color:${GREEN};">${escapeHtml(code)}</div>
</td></tr></table>`
}

function itemsTable(order: OrderMail): string {
    const row = (left: string, right: string, style = '') =>
        `<tr><td style="padding:6px 0;font-size:14px;${style}">${left}</td><td align="right" style="padding:6px 0;font-size:14px;white-space:nowrap;${style}">${right}</td></tr>`
    const items = order.items
        .map((item) =>
            row(
                `${item.quantity}× ${escapeHtml(item.name)} <span style="color:${MUTED};">(${escapeHtml(item.unit)})</span>${item.options
                    .map((line) => `<br><span style="font-size:12px;color:${MUTED};">${escapeHtml(line)}</span>`)
                    .join('')}`,
                money(item.totalCents)
            )
        )
        .join('')
    const fee = order.deliveryFeeCents === 0 ? 'Grátis' : money(order.deliveryFeeCents)
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 16px;border-top:1px solid ${BORDER};border-bottom:1px solid ${BORDER};">
${items}
${row('Subtotal', money(order.subtotalCents), `color:${MUTED};border-top:1px solid ${BORDER};`)}
${row('Entrega', fee, `color:${MUTED};`)}
${order.platformFeeCents > 0 ? row('Taxa de serviço', money(order.platformFeeCents), `color:${MUTED};`) : ''}
${row('<strong>Total</strong>', `<strong>${money(order.totalCents)}</strong>`)}
</table>`
}

function details(rows: [string, string][]): string {
    return rows
        .map(
            ([label, value]) =>
                `<p style="margin:0 0 8px;font-size:14px;line-height:1.5;"><span style="color:${MUTED};">${escapeHtml(label)}:</span> ${escapeHtml(value)}</p>`
        )
        .join('')
}
