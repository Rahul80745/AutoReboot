import { AppState, Alert, Platform, Linking } from "react-native";
import Constants from "expo-constants";
import * as Secure from "expo-secure-store";
import type { NotificationResponse } from "expo-notifications";
import { api, Snapshot } from "./api";
import { installed } from "./identity";

const channel = "updates";
const choice = (id: string) => "alerts.v1." + id;
let enabledFor = "";
let remote = false;
let lastTap = "";
let current = "";

async function configure() {
  const n = await import("expo-notifications");
  n.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true, shouldShowList: true,
      shouldPlaySound: true, shouldSetBadge: false,
    }),
  });
  if (Platform.OS === "android") {
    await n.setNotificationChannelAsync(channel, {
      name: "AutoReboot updates", importance: n.AndroidImportance.HIGH,
      sound: "default", enableVibrate: true, vibrationPattern: [0,200,120,200],
      lockscreenVisibility: n.AndroidNotificationVisibility.PRIVATE,
    });
  }
  return n;
}

async function display(body: string) {
  const n = await import("expo-notifications");
  await n.scheduleNotificationAsync({
    content: { title: "AutoReboot", body, sound: "default", data: { screen: "notifications" } },
    trigger: Platform.OS === "android" ? { channelId: channel } : null,
  });
}

async function register(id: string) {
  const n = await import("expo-notifications");
  const project = Constants.expoConfig?.extra?.firebaseProject;
  if (Platform.OS === "android" && project) {
    const token = (await n.getDevicePushTokenAsync()).data;
    if (current !== id || enabledFor !== id) return false;
    await api("devices", {platform:"fcm",project,token}, "PUT");
  } else if (Constants.easConfig?.projectId) {
    const token = (await n.getExpoPushTokenAsync({ projectId:Constants.easConfig.projectId })).data;
    if (current !== id || enabledFor !== id) return false;
    await api("devices",{token},"PUT");
  } else return false;
  return true;
}

export async function enablePush(id:string, automatic=false) {
  if (!installed) throw Error("Use the installed AutoReboot app to enable notifications.");
  const n = await configure();
  if (current !== id) return;
  const status = automatic ? await n.getPermissionsAsync() : await n.requestPermissionsAsync();
  if (!status.granted) {
    enabledFor = "";
    await Secure.setItemAsync(choice(id), "off");
    if (!automatic) Alert.alert("Notifications are off","Allow AutoReboot notifications in your phone settings.",[
      {text:"Cancel",style:"cancel"},{text:"Open settings",onPress:()=>void Linking.openSettings()}]);
    return;
  }
  if (current !== id) return;
  await Secure.setItemAsync(choice(id),"on");
  enabledFor = id;
  remote = await register(id).catch(()=>false);
  if (!automatic && enabledFor===id) {
    await display("Notifications enabled");
    if (!remote) Alert.alert("App alerts enabled","You'll get alerts while using AutoReboot. Background push is unavailable on this build or connection.");
  }
}

export async function disablePush(id:string) {
  enabledFor = "";
  remote = false;
  await Secure.setItemAsync(choice(id),"off");
  await api("devices",{token:null},"PUT");
  const n = await import("expo-notifications");
  await n.dismissAllNotificationsAsync();
}

export function observeAlerts(id:string, open:()=>void) {
  let disposed=false;
  current=id;
  enabledFor="";
  remote=false;
  if (!id || !installed) return;
  let remove=()=>{};
  const tapped=(response:NotificationResponse|null)=>{
    if (!response || disposed) return;
    const request=response.notification.request;
    if (request.identifier===lastTap) return;
    lastTap=request.identifier;
    open();
  };
  void (async()=>{
    const n=await configure();
    if (disposed) return;
    const sub=n.addNotificationResponseReceivedListener(tapped);
    const updated=n.addPushTokenListener(()=>{
      if (enabledFor===id) void register(id).then(ok=>{if (!disposed) remote=ok;}).catch(()=>{});
    });
    remove=()=>{sub.remove();updated.remove();};
    tapped(await n.getLastNotificationResponseAsync());
    await n.clearLastNotificationResponseAsync();
    const saved=await Secure.getItemAsync(choice(id));
    if (disposed) return;
    if (saved==="on") await enablePush(id,true);
    if (saved===null) {
      await Secure.setItemAsync(choice(id),"later");
      if (!disposed) Alert.alert("Get AutoReboot notifications?",
        "Receive alerts for messages, listings and finance updates. You can change this in Settings.",
        [{text:"Not now",style:"cancel"},{text:"Enable",onPress:()=>{
          if (!disposed) void enablePush(id).catch(()=>Alert.alert("Please try again in Settings."));
        }}]);
    }
  })().catch(()=>{});
  return ()=>{disposed=true;remove();current="";enabledFor="";remote=false;};
}

export function notifyNew(before:Snapshot, after:Snapshot) {
  if (!enabledFor || after.user?.id!==enabledFor || before.user?.id!==enabledFor || remote || AppState.currentState!=="active") return;
  const seen=new Set(before.notifications.map(item=>item.id));
  const fresh=after.notifications.find(item=>!item.read && !seen.has(item.id));
  if (fresh) void display(fresh.icon==="msg"?"You have a new message":"You have a new account update").catch(()=>{});
}
