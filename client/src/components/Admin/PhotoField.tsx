import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { CameraIcon, ImageIcon, Loader2Icon } from 'lucide-react'
import { useRemoteData } from '../../hooks/useRemoteData'
import { getImageStatus } from '../../services/images'
import { inputClass, isHttpUrl } from '../../utils/form'
import {
    PHOTO_ACCEPT,
    PHOTO_ERROR_MESSAGE,
    preparePhoto,
    type PickedPhoto,
} from '../../utils/photo'

interface PhotoFieldProps {
    label: string
    // rótulo do campo de texto, para quem prefere colar um link
    linkLabel: string
    hint?: string
    error?: string
    // endereço da imagem já salva, ou o link digitado
    url: string
    onUrlChange: (url: string) => void
    // foto escolhida no aparelho; só é enviada quando o formulário é salvo
    photo: PickedPhoto | null
    onPhotoChange: (photo: PickedPhoto | null) => void
    // a foto está sendo reduzida: o formulário espera para salvar
    preparing: boolean
    onPreparingChange: (preparing: boolean) => void
    // campo opcional: mostra o botão de tirar a imagem
    removable?: boolean
}

const linkButtonClass =
    'text-app-green text-sm font-medium underline-offset-2 hover:underline'

/**
 * Foto do produto ou logo da loja: escolher no aparelho (câmera ou galeria) ou
 * colar um link. Sem o armazenamento ligado no servidor, sobra só o link.
 */
export default function PhotoField({
    label,
    linkLabel,
    hint,
    error,
    url,
    onUrlChange,
    photo,
    onPhotoChange,
    preparing,
    onPreparingChange,
    removable = false,
}: PhotoFieldProps) {
    const id = useId()
    const fileInput = useRef<HTMLInputElement>(null)
    const status = useRemoteData('image-status', getImageStatus)
    const [pickError, setPickError] = useState<string>()
    const [linkOpen, setLinkOpen] = useState(false)
    // endereço que não abriu: a prévia some até ele mudar
    const [brokenUrl, setBrokenUrl] = useState<string | null>(null)

    // a prévia ocupa memória até o endereço local dela ser liberado
    useEffect(() => {
        if (!photo) return
        return () => URL.revokeObjectURL(photo.previewUrl)
    }, [photo])

    const canUpload = status.loading || status.data?.enabled === true
    const showLink = !photo && (!canUpload || linkOpen)
    const link = url.trim()
    const broken = !photo && link !== '' && brokenUrl === link
    const preview =
        photo?.previewUrl ?? (isHttpUrl(link) && !broken ? link : null)
    const message = pickError ?? error
    const note = message ?? hint
    const noteId = note ? `${id}-note` : undefined

    const pick = async (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        // permite escolher o mesmo arquivo de novo
        e.target.value = ''
        if (!file) return
        setPickError(undefined)
        onPreparingChange(true)
        try {
            const blob = await preparePhoto(file)
            onPhotoChange({ blob, previewUrl: URL.createObjectURL(blob) })
            setLinkOpen(false)
        } catch {
            setPickError(PHOTO_ERROR_MESSAGE)
        } finally {
            onPreparingChange(false)
        }
    }

    return (
        <div
            role="group"
            aria-labelledby={`${id}-label`}
            aria-describedby={noteId}
        >
            <p
                id={`${id}-label`}
                className="mb-2 text-sm font-medium text-zinc-700"
            >
                {label}
            </p>
            <div className="flex items-start gap-4">
                <div
                    className={`bg-app-cream flex-center size-24 shrink-0 overflow-hidden rounded-xl border sm:size-28 ${
                        message ? 'border-app-error' : 'border-zinc-200'
                    }`}
                >
                    {preview ? (
                        <img
                            src={preview}
                            alt={`Prévia: ${label.toLowerCase()}`}
                            onError={() => {
                                if (!photo) setBrokenUrl(link)
                            }}
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <ImageIcon
                            aria-hidden
                            className="size-8 text-zinc-300"
                        />
                    )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                    {canUpload && (
                        <>
                            <input
                                ref={fileInput}
                                hidden
                                type="file"
                                accept={PHOTO_ACCEPT}
                                aria-label="Arquivo da foto"
                                onChange={pick}
                            />
                            <button
                                type="button"
                                disabled={status.loading || preparing}
                                aria-describedby={noteId}
                                onClick={() => fileInput.current?.click()}
                                className="border-app-green text-app-green hover:bg-app-cream inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-wait disabled:opacity-60"
                            >
                                {preparing ? (
                                    <Loader2Icon className="size-4 animate-spin" />
                                ) : (
                                    <CameraIcon className="size-4" />
                                )}
                                {preparing
                                    ? 'Preparando...'
                                    : preview
                                      ? 'Trocar foto'
                                      : 'Escolher foto'}
                            </button>
                        </>
                    )}
                    {photo && (
                        <p
                            role="status"
                            className="text-xs text-zinc-500"
                        >
                            A foto será enviada quando você salvar.{' '}
                            <button
                                type="button"
                                onClick={() => onPhotoChange(null)}
                                className="text-app-green font-medium underline"
                            >
                                Desfazer
                            </button>
                        </p>
                    )}
                    {showLink && (
                        <input
                            type="url"
                            inputMode="url"
                            maxLength={2048}
                            pattern="https?://\S+"
                            placeholder="https://..."
                            aria-label={linkLabel}
                            aria-invalid={Boolean(message)}
                            aria-describedby={noteId}
                            value={url}
                            onChange={(e) => {
                                setPickError(undefined)
                                onUrlChange(e.target.value)
                            }}
                            className={inputClass(message)}
                        />
                    )}
                    {!photo && (canUpload || removable) && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                            {canUpload && (
                                <button
                                    type="button"
                                    aria-expanded={linkOpen}
                                    onClick={() => setLinkOpen(!linkOpen)}
                                    className={linkButtonClass}
                                >
                                    {linkOpen
                                        ? 'Esconder o link'
                                        : 'Usar um link'}
                                </button>
                            )}
                            {removable && link !== '' && (
                                <button
                                    type="button"
                                    onClick={() => onUrlChange('')}
                                    className={linkButtonClass}
                                >
                                    Tirar a imagem
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>
            {broken && (
                <p className="mt-1.5 text-xs text-amber-700">
                    Não foi possível abrir esta imagem. Escolha outra foto ou
                    confira se o link aponta direto para o arquivo.
                </p>
            )}
            {note && (
                <p
                    id={noteId}
                    className={`mt-1.5 text-xs ${message ? 'text-app-error' : 'text-app-text-light'}`}
                >
                    {note}
                </p>
            )}
        </div>
    )
}
