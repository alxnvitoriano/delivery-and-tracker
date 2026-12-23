import { StarIcon } from 'lucide-react'

interface Props {
    // de 0 a 5; a média é arredondada para a estrela mais próxima
    value: number
    className?: string
}

// Estrelas só de leitura
const StarRating = ({ value, className = 'size-4' }: Props) => (
    <span
        role="img"
        aria-label={`Nota ${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} de 5`}
        className="inline-flex items-center gap-0.5"
    >
        {[1, 2, 3, 4, 5].map((star) => (
            <StarIcon
                key={star}
                className={`${className} ${star <= Math.round(value) ? 'text-app-warning fill-app-warning' : 'text-app-border'}`}
            />
        ))}
    </span>
)

export default StarRating
