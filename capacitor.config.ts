import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ordermint.guest',
  appName: 'OrderMint Guest',
  webDir: 'public',
  server: {
    androidScheme: 'https',
    cleartext: true, // Allows testing on local network HTTP
    url: "https://ordermintpms.in/guest-portal",
    allowNavigation: ["ordermintpms.in", "*.ordermintpms.in"]
  },
  appendUserAgent: 'Capacitor OrderMintApp',
};

export default config;
