const iosUrlScheme = process.env.GOOGLE_IOS_URL_SCHEME;
const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
module.exports = {
  name: "AutoReboot",
  slug: "autoreboot",
  version: "1.0.5",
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
    versionCode: 6,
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
    ["expo-notifications", { defaultChannel: "updates" }],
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
  extra: { firebaseProject: process.env.GOOGLE_SERVICES_JSON ? require("fs").existsSync(process.env.GOOGLE_SERVICES_JSON) ? JSON.parse(require("fs").readFileSync(process.env.GOOGLE_SERVICES_JSON, "utf8")).project_info.project_id : "" : "", ...(projectId ? { eas: { projectId } } : {}) },
};
