const iosUrlScheme = process.env.GOOGLE_IOS_URL_SCHEME;
const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
module.exports = {
  name: "AutoReboot",
  slug: "autoreboot",
  version: "1.0.3",
  scheme: "autoreboot",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  ios: {
    bundleIdentifier: "in.autoreboot.marketplace",
    supportsTablet: true,
    usesAppleSignIn: true,
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
  },
  android: {
    versionCode: 4,
    package: "in.autoreboot.marketplace",
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
    blockedPermissions: ["android.permission.RECORD_AUDIO"],
  },
  plugins: [
    "expo-router",
    "expo-font",
    "expo-secure-store",
    "expo-apple-authentication",
    "expo-notifications",
    [
      "expo-splash-screen",
      {
        image: "./assets/mark.png",
        backgroundColor: "#091a3a",
        imageWidth: 150,
      },
    ],
    [
      "expo-image-picker",
      {
        photosPermission: "Choose photos for your listings, chats and profile.",
        cameraPermission: "Take photos of vehicles or your profile.",
        microphonePermission: false,
      },
    ],
    ...(iosUrlScheme
      ? [["@react-native-google-signin/google-signin", { iosUrlScheme }]]
      : []),
  ],
  extra: { ...(projectId ? { eas: { projectId } } : {}) },
};
