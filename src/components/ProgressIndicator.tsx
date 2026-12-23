interface ProgressIndicatorProps {
  label: string
  stage?: string
  processed?: number
  total?: number
}

/** Determinate only when a genuine total is known; otherwise an honest indeterminate bar. */
export function ProgressIndicator({ label, stage, processed, total }: ProgressIndicatorProps) {
  const determinate = typeof total === 'number' && total > 0 && typeof processed === 'number'
  const percent = determinate ? Math.min(100, Math.round((processed / total) * 100)) : undefined
  const text = [stage, determinate ? `${processed} of ${total}` : processed !== undefined ? `${processed} processed` : undefined]
    .filter(Boolean)
    .join(' — ')
  return (
    <div className="stack stack--sm">
      <div
        className={`progress ${determinate ? '' : 'progress--indeterminate'}`}
        role="progressbar"
        aria-label={label}
        aria-valuemin={determinate ? 0 : undefined}
        aria-valuemax={determinate ? 100 : undefined}
        aria-valuenow={percent}
        aria-valuetext={text || undefined}
      >
        <div className="progress__bar" style={determinate ? { width: `${percent}%` } : undefined} />
      </div>
      <p className="live-status" role="status" aria-live="polite">
        {text || label}
      </p>
    </div>
  )
}
