import { useRef, type KeyboardEvent, type ReactNode } from 'react'

export interface TabItem<T extends string> {
  id: T
  label: string
  icon?: ReactNode
  count?: number
}

interface TabsProps<T extends string> {
  tabs: readonly TabItem<T>[]
  selected: T
  onSelect: (id: T) => void
  /** Accessible name for the tab list. */
  label: string
  idPrefix: string
  children: ReactNode
}

export const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`
export const panelId = (prefix: string, id: string) => `${prefix}-panel-${id}`

/** WAI-ARIA tabs with roving tabindex, arrow/Home/End keys and automatic activation. */
export function Tabs<T extends string>({ tabs, selected, onSelect, label, idPrefix, children }: TabsProps<T>) {
  const refs = useRef(new Map<T, HTMLButtonElement>())

  const move = (index: number) => {
    const next = tabs[(index + tabs.length) % tabs.length]
    onSelect(next.id)
    refs.current.get(next.id)?.focus()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    switch (event.key) {
      case 'ArrowRight':
        move(index + 1)
        break
      case 'ArrowLeft':
        move(index - 1)
        break
      case 'Home':
        move(0)
        break
      case 'End':
        move(tabs.length - 1)
        break
      default:
        return
    }
    event.preventDefault()
  }

  return (
    <div className="tabs">
      <div role="tablist" aria-label={label} className="tabs__list">
        {tabs.map((tab, index) => {
          const isSelected = tab.id === selected
          return (
            <button
              key={tab.id}
              ref={element => {
                if (element) refs.current.set(tab.id, element)
                else refs.current.delete(tab.id)
              }}
              type="button"
              role="tab"
              id={tabId(idPrefix, tab.id)}
              aria-selected={isSelected}
              aria-controls={isSelected ? panelId(idPrefix, tab.id) : undefined}
              tabIndex={isSelected ? 0 : -1}
              className="tabs__tab"
              onClick={() => onSelect(tab.id)}
              onKeyDown={event => onKeyDown(event, index)}
            >
              {tab.icon}
              {tab.label}
              {tab.count !== undefined && (
                <span className="tabs__count">
                  {tab.count}
                  <span className="visually-hidden"> items</span>
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div
        role="tabpanel"
        id={panelId(idPrefix, selected)}
        aria-labelledby={tabId(idPrefix, selected)}
        tabIndex={0}
        className="tabs__panel"
      >
        {children}
      </div>
    </div>
  )
}
