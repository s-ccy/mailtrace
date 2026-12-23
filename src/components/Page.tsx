import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { hasNavigated } from '../app/layout/navigationState'
import { RfcText } from './RfcText'

export interface Crumb {
  label: string
  to?: string
}

interface PageProps {
  title: string
  /** Visible heading; defaults to the document title. */
  heading?: ReactNode
  eyebrow?: ReactNode
  lead?: ReactNode
  breadcrumbs?: Crumb[]
  actions?: ReactNode
  narrow?: boolean
  children: ReactNode
  /** Render a custom header (e.g. hero) instead of the default page header. */
  customHeader?: (headingRef: RefObject<HTMLHeadingElement | null>) => ReactNode
}

/** Page wrapper: sets the document title and moves focus to the h1 after in-app navigation. */
export function Page({ title, heading, eyebrow, lead, breadcrumbs, actions, narrow, children, customHeader }: PageProps) {
  useDocumentTitle(title)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const visibleHeading = heading ?? title

  useEffect(() => {
    if (hasNavigated()) headingRef.current?.focus({ preventScroll: true })
  }, [title])

  return (
    <div className={`page ${narrow ? 'page--narrow' : ''}`}>
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumb" className="breadcrumbs">
          <ol>
            {breadcrumbs.map((crumb, index) => (
              <li key={index}>
                {crumb.to ? <Link to={crumb.to}>{crumb.label}</Link> : <span aria-current="page">{crumb.label}</span>}
              </li>
            ))}
          </ol>
        </nav>
      )}
      {customHeader ? (
        customHeader(headingRef)
      ) : (
        <header className="page-header">
          <div className="cluster cluster--between" style={{ alignItems: 'flex-start' }}>
            <div style={{ minWidth: 0, flex: '1 1 420px' }}>
              {eyebrow && <p className="page-header__eyebrow">{eyebrow}</p>}
              <h1 ref={headingRef} tabIndex={-1} id="page-heading">
                {typeof visibleHeading === 'string' ? <RfcText text={visibleHeading} /> : visibleHeading}
              </h1>
              {lead && <div className="page-header__lead">{typeof lead === 'string' ? <RfcText text={lead} /> : lead}</div>}
            </div>
            {actions && <div className="cluster">{actions}</div>}
          </div>
        </header>
      )}
      {children}
    </div>
  )
}
