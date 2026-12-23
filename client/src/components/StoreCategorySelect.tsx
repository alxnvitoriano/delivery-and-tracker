import { categoriesData } from '../assets/assets'
import { inputClass } from '../utils/form'
import type { FieldInputProps } from './FormField'

interface Props extends FieldInputProps {
    value: string
    error?: string
    onChange: (category: string) => void
}

// Tipo da loja (restaurante, lanchonete, açaiteria), dentro de um Field. Os
// produtos da loja aparecem nesta categoria.
const StoreCategorySelect = ({ value, error, onChange, ...field }: Props) => (
    <select
        {...field}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={inputClass(error)}
    >
        <option value="">Selecione uma categoria</option>
        {categoriesData.map((category) => (
            <option
                key={category.slug}
                value={category.slug}
            >
                {category.name}
            </option>
        ))}
    </select>
)

export default StoreCategorySelect
