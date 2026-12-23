const rating = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
})

// nota de 0 a 5 com uma casa, no formato brasileiro: 4,5
export const formatRating = (value: number) => rating.format(value)

export const formatReviewCount = (count: number) =>
    `${count} ${count === 1 ? 'avaliação' : 'avaliações'}`
