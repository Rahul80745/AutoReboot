import React, { useRef, useState, useEffect } from "react";
import {
  View,
  ScrollView,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ActivityIndicator,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, router } from "expo-router";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import {
  T,
  Box,
  Menu,
  Icon,
  Input,
  Btn,
  Listing,
  row,
  grow,
  pick,
  date,
} from "./ui";
import { go, useApp } from "./store";
import { api, RecordData } from "./api";
import { Home, Search, Browse, VehicleView, follow } from "./market";
import { Login, Sell, Account, Loan } from "./forms";
const tabs = [
  ["home", "Home", "home"],
  ["favorites", "Saved", "heart"],
  ["sell", "Sell", "plus"],
  ["messages", "Messages", "message-square"],
  ["profile", "Profile", "user"],
] as const;
const titles: Record<string, string> = {
  owner: "Owner review",
  browse: "Buy",
  search: "Search",
  sell: "Sell a vehicle",
  loan: "Finance enquiry",
  messages: "Messages",
  chat: "Chat",
  support: "Customer support",
  notifications: "Notifications",
  profile: "Profile",
  edit: "Edit profile",
  settings: "Settings",
  password: "Change password",
  finance: "Finance requests",
  favorites: "Saved",
  listings: "My listings",
  vehicle: "Vehicle",
  login: "Sign in",
  seller: "Seller listings",
};
function Chat({ id }: { id: string }) {
  const { d, c, refresh, run, typing } = useApp();
  const [text, set] = useState(""),
    [image, attach] = useState(""),
    last = useRef(0);
  const messages = d.messages.filter((m) => m.chatId === id);
  const chat = d.chats.find((x) => x.id === id),
    l = d.listings.find((x) => x.id === chat?.listingId);
  const url = "chats/" + id;
  const scroll = useRef<ScrollView>(null);
  useEffect(() => {
    if (
      chat &&
      messages.some(
        (m) => m.senderId !== d.user?.id && m.createdAt > chat.lastRead,
      )
    )
      api(url + "/read", {})
        .then(refresh)
        .catch(() => {});
  }, [id, messages.length]);
  if (!chat) return <T>Conversation unavailable</T>;
  const other = d.users.find(
    (u) =>
      u.id === (chat.buyerId === d.user?.id ? chat.sellerId : chat.buyerId),
  );
  return (
    <View style={{ ...grow, padding: 14, gap: 10 }}>
      <View style={row}>
        <Pressable
          style={grow}
          onPress={() => l && go("vehicle", { id: l.id })}
        >
          <T bold>
            {chat.support ? "AutoReboot support" : other?.name || "Member"}
          </T>
          <T dim lines={1}>
            {chat.support
              ? "Private conversation with the owner"
              : l?.title || "Listing removed"}
          </T>
        </Pressable>
        <Icon
          name="trash-2"
          label="Remove conversation"
          onPress={() =>
            Alert.alert(
              "Remove conversation?",
              "This hides it from your messages.",
              [
                { text: "Cancel" },
                {
                  text: "Remove",
                  onPress: () =>
                    run(async () => {
                      await api(url, undefined, "DELETE");
                      await refresh();
                      router.back();
                    }),
                },
              ],
            )
          }
        />
      </View>
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ gap: 8, paddingVertical: 10 }}
        onContentSizeChange={() =>
          scroll.current?.scrollToEnd({ animated: false })
        }
      >
        {chat.support && !messages.length && (
          <T dim>How can we help? Send a message to the AutoReboot owner.</T>
        )}
        {messages.map((m) => {
          const mine = m.senderId === d.user?.id;
          return (
            <View
              key={m.id}
              style={{
                alignSelf: mine ? "flex-end" : "flex-start",
                backgroundColor: mine ? c.tint : c.card,
                maxWidth: "86%",
                padding: 12,
                borderRadius: 18,
              }}
            >
              {m.images?.map((uri: string, i: number) => (
                <Image
                  key={i}
                  source={uri}
                  contentFit="contain"
                  style={{ width: 205, height: 170 }}
                />
              ))}
              {!!m.text && <T>{m.text}</T>}
              <T dim size={11}>
                {new Date(m.createdAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {mine && m.createdAt <= chat.otherRead ? " · Seen" : ""}
              </T>
            </View>
          );
        })}
      </ScrollView>
      {typing === id && <T dim>Typing…</T>}
      {!!image && (
        <Pressable onPress={() => attach("")}>
          <Image source={image} style={{ width: 74, height: 60 }} />
          <T dim>Remove</T>
        </Pressable>
      )}
      <View style={row}>
        <Icon
          name="image"
          label="Attach photo"
          onPress={() => run(async () => attach((await pick()) || ""))}
        />
        <View style={grow}>
          <Input
            placeholder="Message"
            value={text}
            set={(v) => {
              set(v);
              if (Date.now() - last.current > 2200) {
                last.current = Date.now();
                api(url + "/typing", {}).catch(() => {});
              }
            }}
          />
        </View>
        <Icon
          active
          name="send"
          label="Send"
          onPress={() =>
            run(async () => {
              if (!text.trim() && !image) return;
              await api(url + "/messages", {
                text,
                images: image ? [image] : [],
              });
              set("");
              attach("");
              await refresh();
            })
          }
        />
      </View>
    </View>
  );
}
function Support() {
  const { refresh } = useApp();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    api("support/chat", {})
      .then(async ({ id }) => {
        await refresh();
        if (active) go("chat", { id }, true);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [refresh, attempt]);
  return error ? (
    <Box>
      <T>{error}</T>
      <Btn
        label="Try again"
        onPress={() => {
          setError("");
          retry(attempt + 1);
        }}
      />
    </Box>
  ) : (
    <ActivityIndicator />
  );
}
function Body({ screen: s, p }: { screen: string; p: RecordData }) {
  const { d, run, refresh, c, logout } = useApp(),
    l = d.listings.find((x) => x.id === p.id);
  if (s === "owner") {
    const queue = d.listings.filter(x => x.status === "pending").sort((a,b) => a.updatedAt - b.updatedAt);
    return (
      <>
        <T bold size={22}>Pending review ({queue.length})</T>
        <T dim>{queue.length ? "Open a vehicle to check its details and approve it." : "No vehicles awaiting review."}</T>
        {queue.map(item => <Listing key={item.id} l={item} />)}
        <Btn label="Customer support" soft onPress={() => go("messages")} />
        <Btn label="Log out" soft onPress={logout} />
      </>
    );
  }
  if (s === "support") return <Support />;
  if (s === "home") return <Home />;
  if (s === "browse") return <Browse p={p} />;
  if (s === "search") return <Search p={p} />;
  if (s === "login") return <Login key={p.page} owner={p.page === "owner"} />;
  if (s === "vehicle" || s === "loan" || (s === "sell" && p.id)) {
    if (!l) return <T>Listing unavailable</T>;
    if (s === "vehicle") return <VehicleView l={l} />;
    if (s === "loan") return <Loan l={l} />;
  }
  if (s === "sell") return <Sell listing={l} />;
  if (["profile", "edit", "password", "settings"].includes(s))
    return <Account screen={s} />;
  if (s === "messages")
    return (
      <Box>
        <Menu
          title="Customer support"
          icon="headphones"
          onPress={() => go("support")}
        />
        {!d.chats.length && (
          <T dim>Open a vehicle and tap Chat with seller to get started.</T>
        )}
        {d.chats.map((chat) => {
          const other = d.users.find(
            (u) =>
              u.id ===
              (chat.buyerId === d.user?.id ? chat.sellerId : chat.buyerId),
          );
          const last = d.messages.filter((m) => m.chatId === chat.id).at(-1);
          const unread =
            last &&
            last.senderId !== d.user?.id &&
            last.createdAt > chat.lastRead;
          return (
            <Menu
              key={chat.id}
              title={
                (unread ? "●  " : "") +
                (chat.support ? "AutoReboot support" : other?.name || "Member")
              }
              icon="message-circle"
              sub={[
                d.listings.find((l) => l.id === chat.listingId)?.title,
                last?.text,
              ]
                .filter(Boolean)
                .join(" · ")}
              onPress={() => go("chat", { id: chat.id })}
            />
          );
        })}
      </Box>
    );
  if (s === "notifications")
    return (
      <Box>
        {!d.notifications.length ? (
          <T dim>No notifications yet.</T>
        ) : (
          <Btn
            soft
            label="Mark all read"
            onPress={() =>
              run(async () => {
                await api("notifications/read-all", {});
                await refresh();
              })
            }
          />
        )}
        {d.notifications.map((n) => (
          <Menu
            key={n.id}
            title={(n.read ? "" : "● ") + n.title}
            sub={n.body}
            icon="bell"
            onPress={() =>
              run(async () => {
                await api("notifications/" + n.id + "/read", {});
                await refresh();
                follow(n.link);
              })
            }
          />
        ))}
      </Box>
    );
  if (s === "finance")
    return (
      <Box>
        {!d.finance.length && (
          <T dim>Request finance from a vehicle page to track it here.</T>
        )}
        {d.finance.map((r) => (
          <Menu
            key={r.id}
            icon="credit-card"
            title={
              d.listings.find((l) => l.id === r.listingId)?.title ||
              "Vehicle unavailable"
            }
            sub={date(r.createdAt) + " · " + r.status}
            onPress={() => go("vehicle", { id: r.listingId })}
          />
        ))}
      </Box>
    );
  const seller = d.users.find((u) => u.id === p.id);
  const rows = d.listings.filter((x) =>
    s === "listings"
      ? x.sellerId === d.user?.id
      : s === "seller"
        ? x.sellerId === p.id && x.status === "active"
        : d.favorites.includes(x.id),
  );
  return (
    <>
      {s === "seller" && seller && (
        <Box>
          <T bold size={22}>
            {seller.name}
          </T>
          <T dim>
            {seller.business} · Member since {date(seller.createdAt)}
          </T>
        </Box>
      )}
      {rows.length ? (
        rows.map((x) => <Listing key={x.id} l={x} />)
      ) : (
        <Box>
          <T dim>No vehicles here yet.</T>
          <Btn
            label={s === "listings" ? "List a vehicle" : "Browse vehicles"}
            onPress={() => go(s === "listings" ? "sell" : "browse")}
          />
        </Box>
      )}
    </>
  );
}
export default function Screen() {
  const p = useLocalSearchParams<Record<string, string>>();
  const { d, c, offline, busy, run, refresh } = useApp();
  const target = p.page || "home";
  const owner = d.user?.role === "owner";
  const s = owner && !["vehicle","messages","chat"].includes(target)
    ? "owner"
    : target === "owner" && d.user ? "profile"
    : !d.user &&
    !["home", "browse", "search", "seller", "vehicle"].includes(target)
      ? "login"
      : target;
  const scroll = useRef<ScrollView>(null);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [target, p.id, p.cat, p.sub]);
  const back = () =>
    router.canGoBack() ? router.back() : go("home", {}, true);
  const unread = d.chats.some((ch) =>
    d.messages.some(
      (m) =>
        m.chatId === ch.id &&
        m.senderId !== d.user?.id &&
        m.createdAt > ch.lastRead,
    ),
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={grow}
      >
        <View
          style={[
            row,
            {
              paddingHorizontal: 14,
              paddingVertical: 9,
              borderBottomWidth: 1,
              borderColor: c.line,
            },
          ]}
        >
          {s === "home" ? (
            <View style={grow}>
              <Image
                source={require("../assets/logo.png")}
                style={{ height: 40, width: 156 }}
                contentFit="contain"
              />
            </View>
          ) : (
            <>
              <Icon name="arrow-left" label="Back" onPress={back} />
              <T style={grow} size={18} bold lines={1}>
                {titles[s] || "AutoReboot"}
              </T>
            </>
          )}
          {busy && <ActivityIndicator color={c.accent} />}
          {!owner && s !== "login" && (
            <>
              <Icon
                name="heart"
                active={s === "favorites"}
                label="Saved"
                onPress={() => go("favorites")}
              />
              <Icon
                name="bell"
                active={d.notifications.some((n) => !n.read)}
                label="Notifications"
                onPress={() => go("notifications")}
              />
            </>
          )}
        </View>
        {offline && (
          <Pressable onPress={() => run(refresh)}>
            <T style={{ padding: 10, textAlign: "center" }} color={c.accent}>
              Connection interrupted · Tap to retry
            </T>
          </Pressable>
        )}
        {s === "chat" ? (
          <Chat id={p.id} />
        ) : (
          <ScrollView
            ref={scroll}
            contentContainerStyle={{ padding: 16, gap: 15, paddingBottom: 32 }}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={false}
                onRefresh={() => run(refresh)}
              />
            }
          >
            <Body
              key={JSON.stringify([s, p.id, p.cat, p.sub, p.brand, p.filters])}
              screen={s}
              p={p}
            />
          </ScrollView>
        )}
        {!owner && s !== "chat" && (
          <View
            style={{
              ...row,
              gap: 1,
              paddingVertical: 8,
              backgroundColor: c.card,
              borderTopWidth: 1,
              borderColor: c.line,
            }}
          >
            {tabs.map(([key, title, icon]) => {
              const color = key === target ? c.accent : c.muted;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: key === target }}
                  accessibilityLabel={title}
                  style={{ ...grow, alignItems: "center", gap: 3 }}
                  onPress={() => go(key)}
                >
                  <View
                    style={
                      key === "sell"
                        ? {
                            backgroundColor: "#e3154a",
                            borderRadius: 25,
                            padding: 10,
                            marginTop: -16,
                          }
                        : undefined
                    }
                  >
                    <Feather
                      name={icon}
                      size={21}
                      color={
                        key === "sell"
                          ? "white"
                          : key === "messages" && unread
                            ? c.accent
                            : color
                      }
                    />
                  </View>
                  <T size={11} color={color} bold>
                    {title}
                  </T>
                </Pressable>
              );
            })}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
