import { useEffect } from 'react'

export const APP_NAME = 'MailTrace'

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : `${APP_NAME} — Trace the Message. Understand the Threat.`
  }, [title])
}
