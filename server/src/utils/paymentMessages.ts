const UNCONFIRMED_MESSAGE =
    'O Mercado Pago não confirmou o pagamento, e o pedido foi cancelado. Se algum valor for cobrado, ele volta automaticamente.'

// Cobrança sem resposta do Mercado Pago: pode ter sido feita. Se foi, o aviso
// dele chega depois e o valor é estornado.
export const CHARGE_UNCONFIRMED = 'charge_unconfirmed'

// Motivo de recusa do Mercado Pago (status_detail ou código de erro) em
// português, para o cliente entender o que fazer
const REJECTION_MESSAGES: Record<string, string> = {
    [CHARGE_UNCONFIRMED]: UNCONFIRMED_MESSAGE,
    creation_interrupted: UNCONFIRMED_MESSAGE,
    bad_filled_card_data: 'Confira os dados do cartão e tente de novo.',
    invalid_card_token: 'Os dados do cartão expiraram. Preencha de novo.',
    card_insufficient_amount: 'Saldo ou limite insuficiente. Tente outro cartão.',
    insufficient_amount: 'Saldo ou limite insuficiente. Tente outro cartão.',
    amount_limit_exceeded: 'O valor passa do limite do cartão. Tente outro cartão.',
    high_risk: 'O pagamento foi recusado por segurança. Tente outro cartão ou o Pix.',
    rejected_by_issuer: 'O banco emissor recusou o pagamento. Tente outro cartão.',
    required_call_for_authorize: 'Autorize o pagamento com o banco do cartão e tente de novo.',
    card_disabled: 'O cartão está desabilitado. Fale com o banco ou use outro cartão.',
    max_attempts_exceeded: 'Muitas tentativas com este cartão. Use outro cartão ou o Pix.',
    invalid_installments: 'Número de parcelas não aceito para este cartão.',
    processing_error: 'O Mercado Pago não conseguiu processar o pagamento. Tente de novo.',
}

const DEFAULT_REJECTION = 'O pagamento foi recusado. Tente outro cartão ou outra forma de pagamento.'

export const rejectionMessage = (detail: string): string => REJECTION_MESSAGES[detail] ?? DEFAULT_REJECTION
