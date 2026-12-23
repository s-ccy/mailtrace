import type { ReactNode } from 'react'
import { CircleCheck, Info, Lightbulb, OctagonX, TriangleExclamationPoint } from 'lucide-react'

export type CalloutTone = 'info' | 'warning' | 'danger' | 'success' | 'accent' | 'neutral'

const ICONS = {
  info: Info,
  warning: TriangleExclamationPoint,
  danger: OctagonX,
  success: CircleCheck,
  accent: Lightbulb,
  neutral: Info,
} as const

interface CalloutProps {
  tone?: CalloutTone
  title?: ReactNode
  children?: ReactNode
  /** Use role="alert"/"status" only for dynamic announcements. */
  role?: 'alert' | 'status'
  className?: string
}

export function Callout({ tone = 'info', title, children, role, className }: CalloutProps) {
  const Icon = ICONS[tone]
  return (
    <div className={`callout callout--${tone} ${className ?? ''}`} role={role}>
      <Icon size={20} aria-hidden="true" />
      <div className="callout__body">
        {title && <p className="callout__title">{title}</p>}
        {children}
      </div>
    </div>
  )
}
