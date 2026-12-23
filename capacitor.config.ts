import type { CapacitorConfig } from '@capacitor/cli'

// Loaded by the Capacitor CLI through Node's built-in type stripping (TypeScript 7 has no
// classic compiler API), so keep this file to erasable syntax only.
const config: CapacitorConfig = {
  appId: 'org.mailtrace.app',
  appName: 'MailTrace',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
}

export default config
