import fs from 'fs';
import path from 'path';

const target = (process.argv[2] || '').toLowerCase();

const APPS = {
  staff: {
    appId: 'com.ordermint.staff',
    appName: 'OrderMint Staff',
    displayName: 'OrderMint Staff',
    url: 'https://ordermintpms.in/staff-app',
  },
  agent: {
    appId: 'com.ordermint.agent',
    appName: 'OrderMint Agent',
    displayName: 'OrderMint Agent',
    url: 'https://ordermintpms.in/agent-portal',
  },
  pms: {
    appId: 'com.ordermint.pos',
    appName: 'OrderMint PMS',
    displayName: 'OrderMint',
    url: 'https://ordermintpms.in/login',
  },
  room: {
    appId: 'com.ordermint.room',
    appName: 'OrderMint Room',
    displayName: 'OrderMint Room',
    url: 'https://ordermintpms.in/room-portal',
  },
  guest: {
    appId: 'com.ordermint.guest',
    appName: 'OrderMint Guest',
    displayName: 'OrderMint Guest',
    url: 'https://ordermintpms.in/guest-portal',
  },
};

if (!APPS[target]) {
  console.error('Usage: node scripts/switch-ios-app.mjs <staff|agent|pms|room|guest>');
  process.exit(1);
}

const cfg = APPS[target];
const root = process.cwd();

// 1. Update capacitor.config.ts
const capTsPath = path.join(root, 'capacitor.config.ts');
const capTs = `import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: '${cfg.appId}',
  appName: '${cfg.appName}',
  webDir: 'public',
  server: {
    androidScheme: 'https',
    cleartext: true, // Allows testing on local network HTTP
    url: "${cfg.url}",
    allowNavigation: ["ordermintpms.in", "*.ordermintpms.in"]
  },
  appendUserAgent: 'Capacitor OrderMintApp',
};

export default config;
`;
fs.writeFileSync(capTsPath, capTs);

// 2. Update ios/App/App/capacitor.config.json if present
const capJsonPath = path.join(root, 'ios/App/App/capacitor.config.json');
if (fs.existsSync(capJsonPath)) {
  const json = JSON.parse(fs.readFileSync(capJsonPath, 'utf8'));
  json.appId = cfg.appId;
  json.appName = cfg.appName;
  json.server = {
    ...(json.server || {}),
    url: cfg.url,
  };
  fs.writeFileSync(capJsonPath, JSON.stringify(json, null, '\t') + '\n');
}

// 3. Update ios/App/App/Info.plist CFBundleDisplayName
const plistPath = path.join(root, 'ios/App/App/Info.plist');
let plist = fs.readFileSync(plistPath, 'utf8');
plist = plist.replace(
  /(<key>CFBundleDisplayName<\/key>\s*<string>)([^<]*)(<\/string>)/,
  `$1${cfg.displayName}$3`
);
fs.writeFileSync(plistPath, plist);

// 4. Update ios/App/App.xcodeproj/project.pbxproj PRODUCT_BUNDLE_IDENTIFIER
const pbxPath = path.join(root, 'ios/App/App.xcodeproj/project.pbxproj');
let pbx = fs.readFileSync(pbxPath, 'utf8');
pbx = pbx.replace(
  /PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g,
  `PRODUCT_BUNDLE_IDENTIFIER = ${cfg.appId};`
);
fs.writeFileSync(pbxPath, pbx);

console.log(`Switched iOS/Capacitor config to ${cfg.appName} (${cfg.appId}) -> ${cfg.url}`);
