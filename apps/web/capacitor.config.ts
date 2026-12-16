import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.easyrss.app',
  appName: 'EasyRSS',
  webDir: 'dist',
  backgroundColor: '#F7F1E5',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
  },
  ios: {
    contentInset: 'automatic',
    backgroundColor: '#F7F1E5',
    preferredContentMode: 'recommended',
  },
  android: {
    backgroundColor: '#F7F1E5',
    allowMixedContent: false,
  },
}

export default config
