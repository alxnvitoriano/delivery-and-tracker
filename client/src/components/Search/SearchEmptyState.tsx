import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

interface Props {
    icon: LucideIcon
    title: ReactNode
    description: string
    children?: ReactNode
}

const SearchEmptyState = ({
    icon: Icon,
    title,
    description,
    children,
}: Props) => {
    return (
        <div className="animate-fade-in py-10 text-center">
            <div className="flex-center mx-auto mb-4 size-16 rounded-full bg-orange-100">
                <Icon className="text-app-orange size-7" />
            </div>
            <h1 className="text-app-green text-xl font-semibold break-words">
                {title}
            </h1>
            <p className="text-app-text-light mx-auto mt-1.5 max-w-md text-sm">
                {description}
            </p>
            {children && <div className="mt-5">{children}</div>}
        </div>
    )
}

export default SearchEmptyState
