const UNCONFIRMED_MESSAGE =
    'O Mercado Pago não confirmou o pagamento, e o pedido foi cancelado. Se algum valor for cobrado, ele volta automaticamente.'

// Cobrança sem resposta do Mercado Pago: pode ter sido feita. Se foi, o aviso
// dele chega depois e o valor é estornado.
export const CHARGE_UNCONFIRMED = 'charge_unconfirmed'

const CHECK_CARD_MESSAGE = 'Confira os dados do cartão e tente de novo.'
const NO_FUNDS_MESSAGE = 'Saldo ou limite insuficiente. Tente outro cartão.'
const HIGH_RISK_MESSAGE = 'O pagamento foi recusado por segurança. Tente outro cartão ou o Pix.'
const EXPIRED_CARD_DATA_MESSAGE = 'Os dados do cartão expiraram. Preencha de novo.'

// Motivo de recusa do Mercado Pago (status_detail ou código de erro) em
// português, para o cliente entender o que fazer
const REJECTION_MESSAGES: Record<string, string> = {
    [CHARGE_UNCONFIRMED]: UNCONFIRMED_MESSAGE,
    creation_interrupted: UNCONFIRMED_MESSAGE,
    cc_rejected_bad_filled_card_number: CHECK_CARD_MESSAGE,
    cc_rejected_bad_filled_date: CHECK_CARD_MESSAGE,
    cc_rejected_bad_filled_other: CHECK_CARD_MESSAGE,
    cc_rejected_bad_filled_security_code: CHECK_CARD_MESSAGE,
    cc_rejected_insufficient_amount: NO_FUNDS_MESSAGE,
    insufficient_amount: NO_FUNDS_MESSAGE,
    cc_amount_rate_limit_exceeded: 'O valor passa do limite do cartão. Tente outro cartão.',
    cc_rejected_high_risk: HIGH_RISK_MESSAGE,
    rejected_high_risk: HIGH_RISK_MESSAGE,
    cc_rejected_call_for_authorize: 'Autorize o pagamento com o banco do cartão e tente de novo.',
    cc_rejected_card_disabled: 'O cartão está desabilitado. Fale com o banco ou use outro cartão.',
    cc_rejected_card_type_not_allowed: 'Este cartão não tem a função crédito. Use outro cartão ou o Pix.',
    cc_rejected_duplicated_payment: 'Este cartão acabou de fazer um pagamento igual. Aguarde alguns minutos ou use outro.',
    cc_rejected_max_attempts: 'Muitas tentativas com este cartão. Use outro cartão ou o Pix.',
    cc_rejected_invalid_installments: 'Número de parcelas não aceito para este cartão.',
    cc_rejected_time_out: 'O Mercado Pago não conseguiu processar o pagamento. Tente de novo.',
    // erros da API: o token do cartão venceu ou já foi usado
    '2006': EXPIRED_CARD_DATA_MESSAGE,
    '2062': EXPIRED_CARD_DATA_MESSAGE,
    '3003': EXPIRED_CARD_DATA_MESSAGE,
    '3006': EXPIRED_CARD_DATA_MESSAGE,
    '3008': EXPIRED_CARD_DATA_MESSAGE,
}

const DEFAULT_REJECTION = 'O pagamento foi recusado. Tente outro cartão ou outra forma de pagamento.'

export const rejectionMessage = (detail: string): string => REJECTION_MESSAGES[detail] ?? DEFAULT_REJECTION
