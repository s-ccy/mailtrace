import { useEffect, useState } from 'react'
import type { ParserCapabilities, SupportLevel } from '../core/email/parsers/types'
import { RfcText } from './RfcText'

const LEVEL_LABELS: Record<SupportLevel, string> = {
  full: 'Full',
  partial: 'Partial',
  'best-effort': 'Best effort',
  unsupported: 'Not supported',
}

const LEVEL_STYLE: Record<SupportLevel, string> = {
  full: 'badge--success',
  partial: 'badge--info',
  'best-effort': 'badge--warning',
  unsupported: 'badge--danger',
}

export function SupportLevelBadge({ level }: { level: SupportLevel }) {
  return (
    <span className={`badge ${LEVEL_STYLE[level]}`}>
      <span className="visually-hidden">Support level: </span>
      {LEVEL_LABELS[level]}
    </span>
  )
}

/** Honest per-format capability table, generated from the parser adapters' own capability reports. */
let cachedMatrix: readonly ParserCapabilities[] | null = null

/** The parsers are loaded on demand to keep them out of the initial bundle. */
function useSupportMatrix(): readonly ParserCapabilities[] | null {
  const [matrix, setMatrix] = useState(cachedMatrix)
  useEffect(() => {
    if (matrix) return undefined
    let active = true
    void import('../core/email/parsers').then(module => {
      cachedMatrix = module.SUPPORT_MATRIX
      if (active) setMatrix(module.SUPPORT_MATRIX)
    })
    return () => {
      active = false
    }
  }, [matrix])
  return matrix
}

export function SupportMatrix({ detailed = true }: { detailed?: boolean }) {
  const matrix = useSupportMatrix()
  if (!matrix) return <p role="status">Loading supported formats…</p>
  return (
    <div className="table-wrap" role="region" aria-label="Supported email formats" tabIndex={0}>
      <table className="table">
        <caption>Supported email formats and their support levels</caption>
        <thead>
          <tr>
            <th scope="col">Format</th>
            <th scope="col">Extensions</th>
            <th scope="col">Support</th>
            {detailed && <th scope="col">What is extracted</th>}
            <th scope="col">Limitations</th>
            {detailed && <th scope="col">DKIM verifiable</th>}
          </tr>
        </thead>
        <tbody>
          {matrix.map(row => (
            <tr key={row.format}>
              <th scope="row"><RfcText text={row.label} /></th>
              <td className="mono">{row.extensions.join(', ') || '—'}</td>
              <td>
                <SupportLevelBadge level={row.supportLevel} />
              </td>
              {detailed && (
                <td>
                  <ul className="small" style={{ margin: 0 }}>
                    {row.extracts.map(item => (
                      <li key={item}><RfcText text={item} /></li>
                    ))}
                  </ul>
                </td>
              )}
              <td>
                <ul className="small" style={{ margin: 0 }}>
                  {(detailed ? row.limitations : row.limitations.slice(0, 2)).map(item => (
                    <li key={item}><RfcText text={item} /></li>
                  ))}
                </ul>
              </td>
              {detailed && <td>{row.dkimVerifiable ? 'Yes, when the original body is intact' : 'No'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
