import { Link } from 'react-router-dom'
import { MapPinOffIcon } from 'lucide-react'
import SearchEmptyState from '../components/Search/SearchEmptyState'

// Endereço do site que não existe. Fica fora das áreas com login: ninguém é
// mandado entrar na conta por causa de um link errado, e nada é buscado na API.
const NotFound = () => {
    return (
        <div className="mx-auto max-w-7xl px-4 py-16">
            <SearchEmptyState
                icon={MapPinOffIcon}
                title="Página não encontrada"
                description="Este endereço não existe no MucuriFood. Confira o link ou volte ao início."
            >
                <Link
                    to="/"
                    className="bg-app-green hover:bg-app-green-light inline-block rounded-xl px-6 py-3 text-sm font-medium text-white transition-colors"
                >
                    Voltar ao início
                </Link>
            </SearchEmptyState>
        </div>
    )
}

export default NotFound
