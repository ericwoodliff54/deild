// Adds the camera permission deild needs (receipt, item and partner QR scanning) to the Android project. Safe to run more than once. Run after "npx cap sync".
const fs = require('fs');
const path = require('path');
const root = __dirname;
const man = path.join(root, 'android/app/src/main/AndroidManifest.xml');
if (fs.existsSync(man)) {
  let x = fs.readFileSync(man, 'utf8');
  ['android.permission.CAMERA', 'android.permission.INTERNET'].forEach((p) => {
    if (!x.includes(p)) x = x.replace('</manifest>', '    <uses-permission android:name="' + p + '" />\n</manifest>');
  });
  // Play asks for a special declaration for exact alarms, and deild never needs them.
  if (!x.includes('xmlns:tools')) x = x.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ');
  if (!x.includes('SCHEDULE_EXACT_ALARM')) x = x.replace('</manifest>', '    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" tools:node="remove" />\n</manifest>');
  if (!x.includes('android.hardware.camera')) x = x.replace('</manifest>', '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>');
  fs.writeFileSync(man, x);
  console.log('patched AndroidManifest.xml');
}
// Black flash at launch: the window behind the web view is dark on phones in dark mode until the first page paint.
// Make every layer before the web view (launch splash, activity window, web view) white to match the in-app splash.
const resDir = path.join(root, 'android/app/src/main/res/values');
const stylesFile = path.join(resDir, 'styles.xml');
if (fs.existsSync(stylesFile)) {
  fs.writeFileSync(path.join(resDir, 'colors_deild.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="deildSplashBackground">#FFFFFF</color>\n</resources>\n');
  let st = fs.readFileSync(stylesFile, 'utf8');
  if (!st.includes('deildSplashBackground')) {
    // Force a light base theme so Android never paints the dark day/night window color.
    st = st.replace('parent="Theme.AppCompat.DayNight.NoActionBar"', 'parent="Theme.AppCompat.Light.NoActionBar"');
    st = st.replace('<item name="android:background">@null</item>', '<item name="android:background">@null</item>\n        <item name="android:windowBackground">@color/deildSplashBackground</item>\n        <item name="android:forceDarkAllowed">false</item>');
    st = st.replace('<item name="android:background">@drawable/splash</item>', '<item name="android:background">@drawable/splash</item>\n        <item name="android:windowBackground">@color/deildSplashBackground</item>\n        <item name="windowSplashScreenBackground">@color/deildSplashBackground</item>\n        <item name="android:forceDarkAllowed">false</item>');
    fs.writeFileSync(stylesFile, st);
    console.log('patched styles.xml (white launch background)');
  }
}

// Release signing and version numbers, only when the release workflow asks for them (it sets these environment variables).
const gradle = path.join(root, 'android/app/build.gradle');
if (fs.existsSync(gradle) && (process.env.KEYSTORE_FILE || process.env.VERSION_CODE)) {
  let g = fs.readFileSync(gradle, 'utf8');
  if (process.env.VERSION_CODE) g = g.replace(/versionCode \d+/, 'versionCode ' + parseInt(process.env.VERSION_CODE, 10));
  if (process.env.VERSION_NAME) g = g.replace(/versionName "[^"]*"/, 'versionName "' + process.env.VERSION_NAME.replace(/[^0-9A-Za-z.\-]/g, '') + '"');
  if (process.env.KEYSTORE_FILE && !g.includes('signingConfigs')) {
    g = g.replace('    buildTypes {', `    signingConfigs {
        release {
            storeFile file(System.getenv('KEYSTORE_FILE'))
            storePassword System.getenv('KEYSTORE_PASSWORD')
            keyAlias System.getenv('KEY_ALIAS')
            keyPassword System.getenv('KEY_PASSWORD')
        }
    }
    buildTypes {`);
    g = g.replace("        release {\n            minifyEnabled false", "        release {\n            signingConfig signingConfigs.release\n            minifyEnabled false");
  }
  if (process.env.KEYSTORE_FILE && !g.includes('signingConfig signingConfigs.release')) throw new Error('Signing setup was not applied to build.gradle. The Capacitor template may have changed.');
  fs.writeFileSync(gradle, g);
  console.log('patched build.gradle for release');
}
