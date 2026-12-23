import { z } from 'zod'
import { DEFAULT_LIMITS } from '../../core/email/parsers/types'

export const SETTINGS_STORAGE_KEY = 'mailtrace.settings.v1'

export const THEME_OPTIONS = ['system', 'light', 'dark'] as const
export type ThemePreference = (typeof THEME_OPTIONS)[number]

export const MOTION_OPTIONS = ['system', 'reduce', 'full'] as const
export type MotionPreference = (typeof MOTION_OPTIONS)[number]

export const RESOLVER_OPTIONS = ['cloudflare', 'google', 'custom', 'demo'] as const
export type ResolverChoice = (typeof RESOLVER_OPTIONS)[number]

/** Bounds for user-editable limits; enforced both in the UI and by the schema. */
export const LIMIT_BOUNDS = {
  maxUrls: { min: 10, max: 5000 },
  maxMessages: { min: 1, max: 10000 },
  timeoutSeconds: { min: 5, max: 600 },
  trustedTopHops: { min: 0, max: 20 },
} as const

export const MAX_LIST_ITEMS = 50

export interface Settings {
  theme: ThemePreference
  motion: MotionPreference
  onlineVerification: {
    enabled: boolean
    provider: ResolverChoice
    customEndpoint: string
  }
  trustBoundary: {
    trustedTopHops: number
    trustedHostSuffixes: string[]
    trustedAuthservIds: string[]
  }
  limits: {
    maxUrls: number
    maxMessages: number
    timeoutSeconds: number
  }
  progressTracking: boolean
  report: {
    includeSensitive: boolean
  }
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  motion: 'system',
  onlineVerification: { enabled: false, provider: 'cloudflare', customEndpoint: '' },
  trustBoundary: { trustedTopHops: 0, trustedHostSuffixes: [], trustedAuthservIds: [] },
  limits: {
    maxUrls: DEFAULT_LIMITS.maxUrls,
    maxMessages: DEFAULT_LIMITS.maxMessages,
    timeoutSeconds: Math.round(DEFAULT_LIMITS.maxParseMs / 1000),
  },
  progressTracking: false,
  report: { includeSensitive: false },
}

const boundedInt = (bounds: { min: number; max: number }, fallback: number) =>
  z.number().int().min(bounds.min).max(bounds.max).catch(fallback)

const hostList = z
  .array(z.string().trim().toLowerCase().min(1).max(253).regex(/^[a-z0-9.-]+$/))
  .max(MAX_LIST_ITEMS)
  .catch([])

const D = DEFAULT_SETTINGS

/** Every field falls back to its default independently, so one bad value never discards the rest. */
export const settingsSchema = z.object({
  theme: z.enum(THEME_OPTIONS).catch(D.theme),
  motion: z.enum(MOTION_OPTIONS).catch(D.motion),
  onlineVerification: z
    .object({
      enabled: z.boolean().catch(false),
      provider: z.enum(RESOLVER_OPTIONS).catch(D.onlineVerification.provider),
      customEndpoint: z.string().max(2048).catch(''),
    })
    .catch(D.onlineVerification),
  trustBoundary: z
    .object({
      trustedTopHops: boundedInt(LIMIT_BOUNDS.trustedTopHops, D.trustBoundary.trustedTopHops),
      trustedHostSuffixes: hostList,
      trustedAuthservIds: hostList,
    })
    .catch(D.trustBoundary),
  limits: z
    .object({
      maxUrls: boundedInt(LIMIT_BOUNDS.maxUrls, D.limits.maxUrls),
      maxMessages: boundedInt(LIMIT_BOUNDS.maxMessages, D.limits.maxMessages),
      timeoutSeconds: boundedInt(LIMIT_BOUNDS.timeoutSeconds, D.limits.timeoutSeconds),
    })
    .catch(D.limits),
  progressTracking: z.boolean().catch(false),
  report: z.object({ includeSensitive: z.boolean().catch(false) }).catch(D.report),
})

export function parseSettings(input: unknown): Settings {
  if (!input || typeof input !== 'object') return structuredCloneSettings(DEFAULT_SETTINGS)
  const parsed = settingsSchema.safeParse(input)
  return parsed.success ? parsed.data : structuredCloneSettings(DEFAULT_SETTINGS)
}

function structuredCloneSettings(settings: Settings): Settings {
  return JSON.parse(JSON.stringify(settings)) as Settings
}

export function loadSettings(storage: Storage | undefined = safeStorage()): Settings {
  if (!storage) return structuredCloneSettings(DEFAULT_SETTINGS)
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return structuredCloneSettings(DEFAULT_SETTINGS)
    return parseSettings(JSON.parse(raw))
  } catch {
    return structuredCloneSettings(DEFAULT_SETTINGS)
  }
}

/** Returns false when the settings could not be persisted (e.g. storage disabled). */
export function saveSettings(settings: Settings, storage: Storage | undefined = safeStorage()): boolean {
  if (!storage) return false
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
    return true
  } catch {
    return false
  }
}

export function safeStorage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined
  } catch {
    return undefined
  }
}

/** Validates a custom DNS-over-HTTPS endpoint: absolute https URL without credentials. */
export function validateDohEndpoint(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return 'Enter the endpoint URL of a JSON DNS-over-HTTPS service.'
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return 'This is not a valid absolute URL.'
  }
  if (url.protocol !== 'https:') return 'Only https:// endpoints are allowed.'
  if (url.username || url.password) return 'The endpoint must not contain a user name or password.'
  if (url.hash) return 'The endpoint must not contain a fragment (#).'
  return null
}

/** Normalises a user-entered host/authserv-id list (one per line or comma separated). */
export function parseHostList(text: string): { values: string[]; invalid: string[] } {
  const values: string[] = []
  const invalid: string[] = []
  for (const item of text.split(/[\s,]+/)) {
    const value = item.trim().toLowerCase().replace(/^\.+/, '').replace(/\.+$/, '')
    if (!value) continue
    if (/^[a-z0-9.-]{1,253}$/.test(value)) {
      if (!values.includes(value)) values.push(value)
    } else {
      invalid.push(item)
    }
  }
  return { values: values.slice(0, MAX_LIST_ITEMS), invalid }
}
