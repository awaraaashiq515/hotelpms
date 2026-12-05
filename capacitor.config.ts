import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ordermint.pos',
  appName: 'OrderMint PMS',
  webDir: 'public',
  server: {
    androidScheme: 'https',
    cleartext: true, // Allows testing on local network HTTP
    url: "https://ordermintpms.in/login",
    allowNavigation: ["ordermintpms.in", "*.ordermintpms.in"]
  },
  appendUserAgent: 'Capacitor OrderMintApp',
};

export default config;