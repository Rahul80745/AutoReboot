const androidPackage = "in.autoreboot.marketplace";
const fs = require("fs");
const localConfig = require("path").join(__dirname, "google-services.json");
const servicesFile = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(localConfig) ? localConfig : undefined);
let firebaseProject = "";
if (servicesFile) {
  const config = JSON.parse(fs.readFileSync(servicesFile, "utf8"));
  firebaseProject = config.project_info?.project_id;
  if (firebaseProject !== "drag-n-drop-cce47" ||
      !config.client?.some(c => c.client_info?.android_client_info?.package_name === androidPackage)) {
    throw new Error("Use google-services.json for in.autoreboot.marketplace in drag-n-drop-cce47");
  }
}
const iosUrlScheme = process.env.GOOGLE_IOS_URL_SCHEME;
const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
module.exports = {
  name: "AutoReboot",
  slug: "autoreboot",
  version: "1.0.6",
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
    versionCode: 7,
    package: androidPackage,
    ...(servicesFile
      ? { googleServicesFile: servicesFile }
      : {}),
    blockedPermissions: ["android.permission.RECORD_AUDIO"],
  },
  plugins: [
    "expo-router",
    "expo-font",
    "expo-secure-store",
    "expo-apple-authentication",
    ["expo-notifications", { defaultChannel: "updates", icon: "./assets/notification-icon.png" }],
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
  extra: { firebaseProject, ...(projectId ? { eas: { projectId } } : {}) },
};
