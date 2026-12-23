import { Check, Copy, X } from 'lucide-react'
import { useCopy } from '../hooks/useCopy'

interface CopyButtonProps {
  text: string
  /** Describes what is copied, e.g. "URL" — used in the accessible name. */
  label: string
  small?: boolean
  showText?: boolean
}

export function CopyButton({ text, label, small = true, showText = true }: CopyButtonProps) {
  const { state, copy } = useCopy()
  const Icon = state === 'copied' ? Check : state === 'failed' ? X : Copy
  const visible = state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy'
  return (
    <>
      <button
        type="button"
        className={`button button--secondary ${small ? 'button--small' : ''}`}
        onClick={() => void copy(text)}
        aria-label={showText ? undefined : `Copy ${label}`}
      >
        <Icon size={14} aria-hidden="true" />
        {showText && (
          <>
            {visible}
            <span className="visually-hidden"> {label}</span>
          </>
        )}
      </button>
      <span className="visually-hidden" role="status">
        {state === 'copied' ? `${label} copied to clipboard` : state === 'failed' ? `Could not copy ${label}` : ''}
      </span>
    </>
  )
}
