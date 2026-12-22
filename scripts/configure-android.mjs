// Patches the generated Capacitor Android project for:
//   - Android 7.0+ (API 24) compatibility & hardware acceleration
//   - Forced sensorLandscape orientation for Free Fire–style two-thumb AR play
//   - CAMERA, VIBRATE, INTERNET permissions + optional gyroscope/accelerometer features
//   - WebView hardware layer & media playback optimization

import fs from 'fs';
import path from 'path';

const manifestPath = path.join(process.cwd(), 'android', 'app', 'src', 'main', 'AndroidManifest.xml');

if (!fs.existsSync(manifestPath)) {
  console.error('AndroidManifest.xml not found at:', manifestPath);
  console.error('Run "npx cap add android" first.');
  process.exit(1);
}

let manifest = fs.readFileSync(manifestPath, 'utf8');

const requiredPermissions = [
  '<uses-permission android:name="android.permission.INTERNET" />',
  '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.VIBRATE" />',
];

const requiredFeatures = [
  '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  '<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />',
  '<uses-feature android:name="android.hardware.sensor.gyroscope" android:required="false" />',
  '<uses-feature android:name="android.hardware.sensor.accelerometer" android:required="false" />',
];

const toInsert = [];
for (const line of [...requiredPermissions, ...requiredFeatures]) {
  const attrMatch = line.match(/android:name="([^"]+)"/);
  if (attrMatch && !manifest.includes(attrMatch[1])) {
    toInsert.push(`    ${line}`);
  }
}

if (toInsert.length > 0) {
  manifest = manifest.replace('</manifest>', `\n${toInsert.join('\n')}\n</manifest>`);
}

// Enable hardware acceleration, large heap, and cleartext fallback for local Wi-Fi testing.
const appAttrs = [
  ['android:usesCleartextTraffic', 'android:usesCleartextTraffic="true"'],
  ['android:hardwareAccelerated', 'android:hardwareAccelerated="true"'],
  ['android:largeHeap', 'android:largeHeap="true"'],
];
for (const [key, pair] of appAttrs) {
  if (!manifest.includes(key)) {
    manifest = manifest.replace('<application', `<application\n        ${pair}`);
  }
}

// Lock MainActivity to sensorLandscape so players rotate phone sideways like Free Fire / PUBG!
if (manifest.includes('android:screenOrientation=')) {
  manifest = manifest.replace(/android:screenOrientation="[^"]*"/, 'android:screenOrientation="sensorLandscape"');
} else {
  manifest = manifest.replace(
    '<activity',
    '<activity\n            android:screenOrientation="sensorLandscape"'
  );
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('Patched AndroidManifest.xml (sensorLandscape, CAMERA, sensors, hardwareAccelerated, largeHeap).');

// Ensure minSdkVersion = 24 (Android 7.0 Nougat) in variables.gradle.
const varsPath = path.join(process.cwd(), 'android', 'variables.gradle');
if (fs.existsSync(varsPath)) {
  let vars = fs.readFileSync(varsPath, 'utf8');
  vars = vars.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 24');
  fs.writeFileSync(varsPath, vars, 'utf8');
  console.log('Verified minSdkVersion = 24 (Android 7.0+) in variables.gradle.');
}

// Update app display name
const stringsPath = path.join(process.cwd(), 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml');
if (fs.existsSync(stringsPath)) {
  let strings = fs.readFileSync(stringsPath, 'utf8');
  if (!strings.includes('Light Wars Zero-G AR')) {
    strings = strings.replace(
      /<string name="app_name">[^<]*<\/string>/,
      '<string name="app_name">Light Wars Zero-G AR</string>'
    );
    fs.writeFileSync(stringsPath, strings, 'utf8');
  }
}

// Patch MainActivity.java: keep screen on + optimize WebView hardware rendering.
const javaRoot = path.join(process.cwd(), 'android', 'app', 'src', 'main', 'java');
function findMainActivity(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java') {
      return full;
    }
  }
  return null;
}

const mainActivityPath = findMainActivity(javaRoot);
if (mainActivityPath) {
  const src = fs.readFileSync(mainActivityPath, 'utf8');
  const pkgMatch = src.match(/package\s+([^;]+);/);
  const pkg = pkgMatch ? pkgMatch[1] : 'com.lightwars.zerog';
  const patched = `package ${pkg};

import android.content.pm.ActivityInfo;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // Immersive full-screen landscape experience
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        );
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView wv = this.bridge.getWebView();
            wv.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            WebSettings settings = wv.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
            settings.setDomStorageEnabled(true);
        }
    }
}
`;
  fs.writeFileSync(mainActivityPath, patched, 'utf8');
  console.log('Patched MainActivity.java (sensorLandscape, immersive fullscreen, keep screen on, WebView accel).');
}
