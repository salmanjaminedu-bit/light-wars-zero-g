// Patches the generated Capacitor Android project with camera, internet, and vibration permissions
// so MediaPipe person detection & getUserMedia() work cleanly inside the Android WebView.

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

// Allow cleartext HTTP only if user connects to a local Wi-Fi server during testing.
if (!manifest.includes('android:usesCleartextTraffic')) {
  manifest = manifest.replace(
    '<application',
    '<application\n        android:usesCleartextTraffic="true"'
  );
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('Patched AndroidManifest.xml with CAMERA, VIBRATE, and network permissions.');

// Ensure app stays awake while playing AR shooter.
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

// Add FLAG_KEEP_SCREEN_ON inside MainActivity.java so screen never dims mid-match.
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
  if (!src.includes('FLAG_KEEP_SCREEN_ON')) {
    const pkgMatch = src.match(/package\s+([^;]+);/);
    const pkg = pkgMatch ? pkgMatch[1] : 'com.lightwars.zerog';
    const patched = `package ${pkg};

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}
`;
    fs.writeFileSync(mainActivityPath, patched, 'utf8');
    console.log('Patched MainActivity.java with FLAG_KEEP_SCREEN_ON.');
  }
}
