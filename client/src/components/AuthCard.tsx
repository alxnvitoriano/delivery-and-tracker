import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BikeIcon } from 'lucide-react'

interface AuthCardProps {
    title: string
    subtitle?: ReactNode
    children: ReactNode
}

// Moldura das telas de senha: logo, título e conteúdo centralizados, no mesmo
// visual da coluna do formulário de login
export default function AuthCard({ title, subtitle, children }: AuthCardProps) {
    return (
        <div className="flex-center bg-app-cream min-h-screen px-4 py-12">
            <div className="w-full max-w-md">
                <div className="mb-8 text-center">
                    <Link
                        to="/"
                        className="mb-6 inline-flex items-center gap-2"
                    >
                        <BikeIcon className="text-app-green size-8" />
                        <span className="text-app-green text-2xl font-semibold">
                            MucuriFood
                        </span>
                    </Link>
                    <h1 className="text-app-green mb-2 text-2xl font-semibold">
                        {title}
                    </h1>
                    {subtitle && (
                        <p className="text-app-text-light text-sm">{subtitle}</p>
                    )}
                </div>
                {children}
            </div>
        </div>
    )
}
