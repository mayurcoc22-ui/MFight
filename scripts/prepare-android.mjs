import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const androidDir = path.join(rootDir, 'android');
const appMainDir = path.join(androidDir, 'app', 'src', 'main');

if (!fs.existsSync(appMainDir)) {
  console.error('Android project not found. Run `npx cap add android` first.');
  process.exit(1);
}

// 1. Patch AndroidManifest.xml for sensorLandscape, haptic vibration, and local LAN WebSockets
const manifestPath = path.join(appMainDir, 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');

if (!manifest.includes('android.permission.VIBRATE')) {
  manifest = manifest.replace(
    '</manifest>',
    '    <uses-permission android:name="android.permission.VIBRATE" />\n</manifest>'
  );
}

if (!manifest.includes('android:usesCleartextTraffic')) {
  manifest = manifest.replace(
    '<application',
    '<application\n        android:usesCleartextTraffic="true"'
  );
}

if (!manifest.includes('android:screenOrientation')) {
  manifest = manifest.replace(
    '<activity',
    '<activity\n            android:screenOrientation="sensorLandscape"'
  );
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('Patched AndroidManifest.xml (sensorLandscape, VIBRATE, LAN cleartext).');

// 2. Patch MainActivity.java for edge-to-edge immersive fullscreen and keep-screen-on
const mainActivityPath = path.join(
  appMainDir,
  'java',
  'com',
  'ashenblade',
  'game',
  'MainActivity.java'
);

if (fs.existsSync(mainActivityPath)) {
  const mainActivityCode = `package com.ashenblade.game;

import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUI();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemUI();
        }
    }

    @SuppressWarnings("deprecation")
    private void hideSystemUI() {
        View decorView = getWindow().getDecorView();
        decorView.setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }
}
`;
  fs.writeFileSync(mainActivityPath, mainActivityCode, 'utf8');
  console.log('Patched MainActivity.java for immersive fullscreen landscape mode.');
}

// 3. Install Ashen Blade launcher icons across Android mipmap densities
const resDir = path.join(appMainDir, 'res');
const icon512 = path.join(rootDir, 'public', 'pwa-512x512.png');
const icon192 = path.join(rootDir, 'public', 'pwa-192x192.png');

if (fs.existsSync(icon512) && fs.existsSync(resDir)) {
  const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
  if (fs.existsSync(anydpiDir)) {
    fs.rmSync(anydpiDir, { recursive: true, force: true });
  }

  for (const entry of fs.readdirSync(resDir)) {
    if (!entry.startsWith('mipmap-')) continue;
    const targetDir = path.join(resDir, entry);
    if (!fs.statSync(targetDir).isDirectory()) continue;

    const srcIcon =
      (entry.includes('mdpi') || entry.includes('hdpi')) && fs.existsSync(icon192)
        ? icon192
        : icon512;

    for (const iconName of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      fs.copyFileSync(srcIcon, path.join(targetDir, iconName));
    }
  }
  console.log('Installed Ashen Blade Android launcher icons.');
}
