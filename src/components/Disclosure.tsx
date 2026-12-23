import { useId, useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'

interface DisclosureProps {
  summary: ReactNode
  children: ReactNode
  defaultOpen?: boolean
  open?: boolean
  onToggle?: (open: boolean) => void
  /** Wraps the toggle button in a heading for document outline. */
  headingLevel?: 2 | 3 | 4
  className?: string
}

export function Disclosure({ summary, children, defaultOpen = false, open, onToggle, headingLevel, className }: DisclosureProps) {
  const [internal, setInternal] = useState(defaultOpen)
  const isOpen = open ?? internal
  const id = useId()
  const toggle = () => {
    const next = !isOpen
    if (open === undefined) setInternal(next)
    onToggle?.(next)
  }
  const button = (
    <button type="button" className="disclosure__button" aria-expanded={isOpen} aria-controls={id} onClick={toggle}>
      <ChevronRight size={18} aria-hidden="true" className="disclosure__chevron" />
      <span className="disclosure__summary">{summary}</span>
    </button>
  )
  const Heading = headingLevel ? (`h${headingLevel}` as const) : null
  return (
    <div className={`disclosure ${className ?? ''}`}>
      {Heading ? <Heading style={{ margin: 0, fontSize: 'inherit' }}>{button}</Heading> : button}
      <div id={id} className="disclosure__panel" hidden={!isOpen}>
        {isOpen && children}
      </div>
    </div>
  )
}
