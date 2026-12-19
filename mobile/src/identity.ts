import { Platform } from "react-native";
import Constants from "expo-constants";
import { api } from "./api";
export const installed =
  Platform.OS !== "web" && Constants.executionEnvironment !== "storeClient";
export async function google(webClientId: string) {
  const { GoogleSignin, isSuccessResponse } =
    await import("@react-native-google-signin/google-signin");
  GoogleSignin.configure({
    webClientId,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_ID,
  });
  await GoogleSignin.hasPlayServices();
  const response = await GoogleSignin.signIn();
  if (!isSuccessResponse(response)) return false;
  await api("auth/google", { credential: response.data.idToken });
  return true;
}
export async function apple() {
  const a = await import("expo-apple-authentication");
  const result = await a.signInAsync({
    requestedScopes: [
      a.AppleAuthenticationScope.FULL_NAME,
      a.AppleAuthenticationScope.EMAIL,
    ],
  });
  await api("auth/apple", {
    identityToken: result.identityToken,
    name: [result.fullName?.givenName, result.fullName?.familyName]
      .filter(Boolean)
      .join(" "),
  });
}
export async function enablePush() {
  const projectId = Constants.easConfig?.projectId;
  if (!projectId || !installed)
    throw Error(
      "Device notifications require a configured EAS build. In-app notifications are available.",
    );
  const n = await import("expo-notifications");
  if (Platform.OS === "android")
    await n.setNotificationChannelAsync("default", {
      name: "Updates",
      importance: n.AndroidImportance.HIGH,
    });
  if (!(await n.requestPermissionsAsync()).granted)
    throw Error("Allow notifications in device settings.");
  const token = (await n.getExpoPushTokenAsync({ projectId })).data;
  await api("devices", { token }, "PUT");
}
