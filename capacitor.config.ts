import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.shurjo.undercover',
  appName: 'Undercover',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
};

export default config;
