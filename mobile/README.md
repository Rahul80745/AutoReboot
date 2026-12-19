# AutoReboot mobile

Android and iOS customer app built with Expo SDK 54, React Native, TypeScript and Expo Router. The website and the apps use the same Express API and Railway SQLite database. The owner console stays on the website. No database files or database credentials are shipped with the app.

## Development

Use Node 22.13+ and run these commands from mobile.

    npm ci
    npm run typecheck
    npx expo start

The default API is production. For isolated development, run the server from the repository root with a separate DATABASE_FILE and set EXPO_PUBLIC_API_URL in mobile/.env.local to its reachable origin without a trailing slash. Use HTTPS for release builds. A physical device needs a reachable host, not the developer machine's localhost. Use a compatible Expo Go client for basic navigation or a native build for identity and device notifications. Run npm test at the repository root for the shared API tests.

## Build and distribution

The Android package and iOS bundle ID are both in.autoreboot.marketplace. Confirm ownership before registering them. Native folders are generated from app.config.js by Expo. Regenerate after changing native configuration.

    npx eas-cli@latest login
    npx eas-cli@latest init
    npx eas-cli@latest build --platform android --profile preview
    npx eas-cli@latest build --platform ios --profile simulator
    npx eas-cli@latest build --platform all --profile production

For the dynamic Expo config, set EXPO_PUBLIC_EAS_PROJECT_ID to the linked project's UUID locally and in the EAS build environment. Preview produces an Android APK. Production requires signing credentials and generates Play Store and App Store builds. An iOS simulator build requires a Mac to run. The bundle script exports JS bytecode and assets only.

## Optional integrations

- Google on Android requires an Android OAuth client in the web client's Google project, registered with the package name and each signing certificate SHA-1, including Play App Signing for store releases. Set EXPO_PUBLIC_GOOGLE_ANDROID_READY=true once configured.
- Google on iOS requires an iOS OAuth client. Set EXPO_PUBLIC_GOOGLE_IOS_ID and GOOGLE_IOS_URL_SCHEME (reversed client ID). Both platforms use the API's Google web client ID as the token audience. Never ship a client secret.
- Enable Sign in with Apple in the Apple developer account, provision the app and set APPLE_BUNDLE_ID=in.autoreboot.marketplace on the API. Existing accounts should keep using their original sign-in method.
- For remote notifications configure FCM v1 and APNs credentials in EAS, supply GOOGLE_SERVICES_JSON as an Android build file variable, and enable notifications in Settings on a physical device. Set EXPO_ACCESS_TOKEN only on the API if Expo push security is enabled.
- Before distribution test signed builds with real devices for sign-in, photo capture, message delivery, private photos, push permission and logout. Check account deletion and privacy requirements for each store.
