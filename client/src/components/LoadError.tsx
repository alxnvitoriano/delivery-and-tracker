interface Props {
    title?: string
    message: string
    onRetry: () => void
}

// Aviso de quando os dados não puderam ser carregados da API
const LoadError = ({
    title = 'Não foi possível carregar',
    message,
    onRetry,
}: Props) => {
    return (
        <div
            role="alert"
            className="py-16 text-center"
        >
            <p className="text-app-green mb-1 text-lg font-semibold">{title}</p>
            <p className="text-app-text-light mb-5 text-sm">{message}</p>
            <button
                type="button"
                onClick={onRetry}
                className="bg-app-green hover:bg-app-green-light rounded-xl px-5 py-2 text-sm font-medium text-white transition-colors"
            >
                Tentar novamente
            </button>
        </div>
    )
}

export default LoadError
