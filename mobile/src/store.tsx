import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";
import {
  AppState,
  useColorScheme,
  Platform,
  Animated,
  AccessibilityInfo,
  Alert,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Secure from "expo-secure-store";
import {
  restore,
  sync,
  empty,
  Snapshot,
  api,
  clear,
  origin,
  headers,
} from "./api";
import { router } from "expo-router";
import EventSource from "react-native-sse";
const day = {
  bg: "#f3f5fa",
  card: "#fff",
  ink: "#111e3e",
  muted: "#53627e",
  line: "#dfe5ee",
  tint: "#ffedf1",
  accent: "#d90d42",
};
const night = {
  bg: "#0c1122",
  card: "#171f36",
  ink: "#f6f8ff",
  muted: "#b2bfd9",
  line: "#2c3752",
  tint: "#402237",
  accent: "#ff537e",
};
type State = {
  d: Snapshot;
  c: typeof day;
  dark: boolean;
  toggle: () => void;
  refresh: () => Promise<void>;
  offline: boolean;
  busy: boolean;
  run: (task: () => Promise<unknown>) => Promise<void>;
  logout: () => void;
  typing: string;
};
const Context = createContext<State>(null!);
export const useApp = () => useContext(Context);
export function go(
  screen: string,
  params: Record<string, string> = {},
  replace = false,
) {
  const path = { pathname: screen === "home" ? "/" : "/" + screen, params };
  if (replace) router.replace(path);
  else router.navigate(path);
}
export function Provider({ children }: { children: React.ReactNode }) {
  const [d, set] = useState(empty),
    current = useRef(empty),
    [offline, fail] = useState(false),
    [busy, loading] = useState(false),
    [active, setActive] = useState(true),
    [typing, type] = useState("");
  const [theme, change] = useState<boolean>(),
    system = useColorScheme(),
    dark = theme ?? system === "dark";
  const [ready, init] = useState(false),
    [splash, show] = useState(true),
    opacity = useRef(new Animated.Value(1)).current;
  const lock = useRef(false),
    queue = useRef(Promise.resolve());
  const refresh = useCallback(() => {
    const next = queue.current.then(async () => {
      const data = await sync(current.current);
      current.current = data;
      set(data);
      fail(false);
    });
    queue.current = next.catch(() => fail(true));
    return next;
  }, []);
  const reload = () => refresh().catch(() => {});
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) =>
      setActive(s === "active"),
    );
    restore()
      .then(() => (Platform.OS === "web" ? null : Secure.getItemAsync("theme")))
      .then((t) => {
        if (t) change(t === "dark");
      })
      .catch(() => fail(true))
      .finally(() => {
        init(true);
      });
    let stopped = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (stopped) return;
      if (reduce) return show(false);
      Animated.timing(opacity, {
        toValue: 0,
        delay: 1550,
        duration: 850,
        useNativeDriver: true,
      }).start(() => show(false));
    });
    return () => {
      sub.remove();
      stopped = true;
    };
  }, []);
  useEffect(() => {
    if (!ready || !active) return;
    reload();
    const timer = setInterval(reload, 15000);
    let stop: ReturnType<typeof setTimeout>;
    const events =
      d.user && Platform.OS !== "web"
        ? new EventSource<"sync" | "typing">(origin + "/api/events", {
            headers: headers(),
            pollingInterval: 6000,
          })
        : null;
    events?.addEventListener("sync", reload);
    events?.addEventListener("typing", (e) => {
      if (e.data) {
        type(JSON.parse(e.data).chatId);
        clearTimeout(stop);
        stop = setTimeout(() => type(""), 2400);
      }
    });
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
      events?.removeAllEventListeners();
      events?.close();
    };
  }, [ready, active, d.user?.id]);
  async function run(task: () => Promise<unknown>) {
    if (lock.current) return;
    lock.current = true;
    loading(true);
    try {
      await task();
    } catch (e: any) {
      if (e.code !== "ERR_REQUEST_CANCELED")
        Alert.alert("AutoReboot", e.message || "Please try again");
    } finally {
      lock.current = false;
      loading(false);
    }
  }
  const toggle = () => {
    change(!dark);
    if (Platform.OS !== "web")
      Secure.setItemAsync("theme", dark ? "light" : "dark").catch(() => {});
  };
  const logout = () =>
    run(async () => {
      await api("auth/logout", {});
      await clear();
      await queue.current;
      set(empty);
      current.current = empty;
      router.dismissAll();
      go("home", {}, true);
      reload();
    });
  return (
    <Context.Provider
      value={{
        d,
        dark,
        c: dark ? night : day,
        toggle,
        refresh,
        offline,
        busy,
        run,
        logout,
        typing,
      }}
    >
      <StatusBar style={splash || dark ? "light" : "dark"} />
      {ready && children}
      {splash && (
        <Animated.View
          pointerEvents="auto"
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 100,
            backgroundColor: "#091a3a",
            alignItems: "center",
            justifyContent: "center",
            opacity,
          }}
        >
          <Animated.Image
            source={require("../assets/logo-dark-full.png")}
            resizeMode="contain"
            style={{
              width: "82%",
              height: 130,
              transform: [
                {
                  scale: opacity.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1.08, 1],
                  }),
                },
              ],
            }}
          />
        </Animated.View>
      )}
    </Context.Provider>
  );
}
