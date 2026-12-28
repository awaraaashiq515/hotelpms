import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ordermint.room',
  appName: 'OrderMint Room',
  webDir: 'public',
  server: {
    androidScheme: 'https',
    cleartext: true, // Allows testing on local network HTTP
    url: "https://ordermintpms.in/room-portal",
    allowNavigation: ["ordermintpms.in", "*.ordermintpms.in"]
  },
  appendUserAgent: 'Capacitor OrderMintApp',
};

export default config;
