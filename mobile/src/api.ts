import * as Secure from "expo-secure-store";
import { Platform } from "react-native";
export const origin =
  process.env.EXPO_PUBLIC_API_URL ||
  "https://autoreboot-production-e779ea48.up.railway.app";
if (!__DEV__ && !origin.startsWith("https://")) throw Error("HTTPS required");
const key = "ar.session." + origin.replace(/[^a-zA-Z0-9]/g, "_");
let token = "";
export const headers = (): Record<string, string> =>
  token ? { Authorization: "Bearer " + token } : {};
export async function restore() {
  if (Platform.OS !== "web") token = (await Secure.getItemAsync(key)) || "";
}
export async function clear() {
  token = "";
  if (Platform.OS !== "web") await Secure.deleteItemAsync(key);
}
export async function api(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
) {
  const native = Platform.OS !== "web";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const r = await fetch(origin + "/api/" + path, {
      method,
      credentials: native ? "omit" : "include",
      signal: controller.signal,
      headers: {
        ...headers(),
        ...(native ? { "X-AutoReboot-Client": "native" } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await r.json().catch(() => null);
    if (!r.ok || !data)
      throw Error(data?.error || "Cannot reach AutoReboot. Please try again.");
    const session = r.headers.get("X-AutoReboot-Session");
    if (native && session) {
      await Secure.setItemAsync(key, session);
      token = session;
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}
export type RecordData = Record<string, any>;
export type Vehicle = RecordData & {
  id: string;
  title: string;
  category: string;
  price: number;
  photos: string[];
  sellerId: string;
  status: string;
  updatedAt: number;
};
export interface Snapshot {
  user: RecordData | null;
  users: RecordData[];
  listings: Vehicle[];
  favorites: string[];
  chats: RecordData[];
  messages: RecordData[];
  finance: RecordData[];
  notifications: RecordData[];
  formFields: RecordData[];
  layoutHidden: string[];
  banners: RecordData[];
  appleBundleId?: string;
  googleClientId?: string;
}
export const empty: Snapshot = {
  user: null,
  users: [],
  listings: [],
  favorites: [],
  chats: [],
  messages: [],
  finance: [],
  notifications: [],
  formFields: [],
  layoutHidden: [],
  banners: [],
};
export async function sync(old: Snapshot): Promise<Snapshot> {
  const last = old.listings.reduce((n, l) => Math.max(n, l.updatedAt), 0);
  const ms = old.messages.at(-1)?.createdAt || 0;
  const res = await api("bootstrap?ls=" + (last + 1) + "&ms=" + ms);
  if (old.user?.id !== res.user?.id && (last || ms))
    return { ...empty, ...(await api("bootstrap")) };
  const keep = new Set(res.listingIds),
    chats = new Set((res.chats || []).map((c: RecordData) => c.id));
  const merge = (items: RecordData[], incoming: RecordData[] = []) =>
    Array.from(new Map([...items, ...incoming].map((i) => [i.id, i])).values());
  return {
    ...empty,
    ...res,
    listings: merge(old.listings, res.listings)
      .filter((l) => keep.has(l.id))
      .sort((a, b) => b.createdAt - a.createdAt),
    messages: merge(old.messages, res.messages).filter((m) =>
      chats.has(m.chatId),
    ),
  };
}
