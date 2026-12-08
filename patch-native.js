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
  // Invite links (twinravensdigital.com/deild-invite) open the app when it is installed. Needs assetlinks.json on the website.
  if (!x.includes('deild-invite')) x = x.replace('</activity>', `    <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="twinravensdigital.com" android:pathPrefix="/deild-invite" />
            </intent-filter>
        </activity>`);
  // Keep Android cloud backup off: the app stores each partner's sign-in key on the phone, and a restored copy on a second phone would break "one phone per partner".
  x = x.replace('android:allowBackup="true"', 'android:allowBackup="false"');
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
    // Android 12 and newer: set the system launch screen colour directly, so nothing else can decide it.
    const v31 = path.join(root, 'android/app/src/main/res/values-v31');
    fs.mkdirSync(v31, { recursive: true });
    fs.writeFileSync(path.join(v31, 'styles.xml'), `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
        <item name="android:windowBackground">@color/deildSplashBackground</item>
        <item name="android:windowSplashScreenBackground">@color/deildSplashBackground</item>
        <item name="windowSplashScreenBackground">@color/deildSplashBackground</item>
        <item name="android:forceDarkAllowed">false</item>
    </style>
</resources>
`);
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

// Code shrinking (R8) for the Play release only. It makes the app smaller and puts the mapping file inside the .aab, which clears Play's
// "no deobfuscation file" warning. Test APKs stay unshrunk. The keep rules stop R8 from removing code that Capacitor and its plugins load by name.
const proguard = path.join(root, 'android/app/proguard-rules.pro');
if (fs.existsSync(gradle0()) && fs.existsSync(proguard) && process.env.KEYSTORE_FILE) {
  let pr = fs.readFileSync(proguard, 'utf8');
  if (!pr.includes('deild keep rules')) {
    pr += `
# deild keep rules
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,Exceptions,SourceFile,LineNumberTable
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.** { *; }
-keep class com.twinravensdigital.deild.** { *; }
-keep class com.revenuecat.** { *; }
-keep class com.android.billingclient.** { *; }
-keep public class * extends com.getcapacitor.Plugin
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
-keepclassmembers class * { @com.getcapacitor.PluginMethod <methods>; @com.getcapacitor.annotation.PermissionCallback <methods>; @com.getcapacitor.annotation.ActivityCallback <methods>; }
-dontwarn com.revenuecat.**
-dontwarn kotlinx.**
`;
    fs.writeFileSync(proguard, pr);
  }
  let g0 = fs.readFileSync(gradle0(), 'utf8');
  if (/minifyEnabled false/.test(g0)) {
    g0 = g0.replace(/minifyEnabled false/, 'minifyEnabled true');
    fs.writeFileSync(gradle0(), g0);
    console.log('turned on code shrinking for the release build');
  }
  // Native debug symbols: clears Play's "you've not uploaded debug symbols" warning. The symbols go inside the .aab, nothing to upload by hand.
  g0 = fs.readFileSync(gradle0(), 'utf8');
  if (!g0.includes('debugSymbolLevel')) {
    g0 = g0.replace(/(minifyEnabled true)/, "$1\n            ndk { debugSymbolLevel 'SYMBOL_TABLE' }");
    fs.writeFileSync(gradle0(), g0);
    console.log('added native debug symbols to the release build');
  }
}
function gradle0() { return path.join(root, 'android/app/build.gradle'); }
