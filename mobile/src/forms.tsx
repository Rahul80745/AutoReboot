import React, { useState } from "react";
import {
  View,
  Pressable,
  Switch,
  useWindowDimensions,
  Platform,
  Alert,
  Linking,
} from "react-native";
import { Image } from "expo-image";
import { router, usePathname } from "expo-router";
import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle as AppleStyle,
  AppleAuthenticationButtonType as AppleType,
} from "expo-apple-authentication";
import { useApp, go } from "./store";
import { api, RecordData, Vehicle, origin, headers } from "./api";
import { apple, google, installed } from "./identity";
import { enablePush, disablePush } from "./alerts";
import {
  T,
  Box,
  Btn,
  Menu,
  Icon,
  Input,
  Select,
  Listing,
  Help,
  pick,
  row,
  grow,
  date,
} from "./ui";
import { CATS, SUBS, STATES, BRAND_SERIES } from "./catalog";
export function Login({ owner = false }: { owner?: boolean }) {
  const path = usePathname();
  const { d, run, refresh, c, dark } = useApp();
  const [signup, mode] = useState(false),
    [v, update] = useState<RecordData>({});
  const done = async () => {
    await refresh();
    if (owner) return go("owner", {}, true);
    if (path !== "/login") return;
    if (router.canGoBack()) router.back();
    else go("home", {}, true);
  };
  return (
    <>
      <Pressable onLongPress={() => go("owner")} disabled={owner}>
      <Image
        source={require("../assets/logo.png")}
        style={{ height: 54 }}
        contentFit="contain"
      />
      </Pressable>
      <Box>
        <T bold size={26}>
          {owner ? "Owner sign in" : signup ? "Create your account" : "Welcome back"}
        </T>
        <T dim>Use your AutoReboot account on any device.</T>
        {(signup
          ? ["name", "email", "phone", "password"]
          : ["id", "password"]
        ).map((k) => (
          <Input
            key={k}
            label={
              (
                {
                  name: "Full name",
                  email: "Email",
                  phone: "Mobile number",
                  password: "Password",
                  id: "Email or mobile number",
                } as Record<string, string>
              )[k]
            }
            set={(x) => update({ ...v, [k]: x })}
            value={v[k]}
            keyboard={
              k === "phone"
                ? "phone-pad"
                : k === "email"
                  ? "email-address"
                  : "default"
            }
            secret={k === "password"}
          />
        ))}
        <Btn
          label={signup ? "Create account" : "Log in"}
          onPress={() =>
            run(async () => {
              await api(signup ? "auth/register" : "auth/login", owner ? { ...v, as: "owner" } : v);
              await done();
            })
          }
        />
        {!owner && <>
        {installed &&
          !!d.googleClientId &&
          (Platform.OS === "android"
            ? process.env.EXPO_PUBLIC_GOOGLE_ANDROID_READY === "true"
            : !!process.env.EXPO_PUBLIC_GOOGLE_IOS_ID) && (
            <>
              <View style={row}>
                <View style={{ ...grow, height: 1, backgroundColor: c.line }} />
                <T dim>or</T>
                <View style={{ ...grow, height: 1, backgroundColor: c.line }} />
              </View>
              <Btn
                soft
                label={(signup ? "Sign up" : "Sign in") + " with Google"}
                onPress={() =>
                  run(async () => {
                    if (await google(d.googleClientId!)) await done();
                  })
                }
              />
            </>
          )}
        {installed &&
          Platform.OS === "ios" &&
          d.appleBundleId === "in.autoreboot.marketplace" && (
            <AppleAuthenticationButton
              buttonStyle={dark ? AppleStyle.WHITE : AppleStyle.BLACK}
              buttonType={AppleType.SIGN_IN}
              cornerRadius={22}
              style={{ height: 46 }}
              onPress={() =>
                run(async () => {
                  await apple();
                  await done();
                })
              }
            />
          )}
        <Pressable
          style={{ padding: 10 }}
          onPress={() => {
            mode(!signup);
            update({});
          }}
        >
          <T bold color={c.accent} style={{ textAlign: "center" }}>
            {signup
              ? "Already registered? Log in"
              : "New to AutoReboot? Sign up"}
          </T>
        </Pressable>
        </>}
      </Box>
      <Help />
      <Btn label="Continue browsing" soft onPress={() => go("home")} />
    </>
  );
}
export function Account({ screen }: { screen: string }) {
  const { d, c, run, refresh, logout, toggle, dark } = useApp(),
    me = d.user!;
  const [v, set] = useState<RecordData>(
    screen === "edit"
      ? {
          name: me.name,
          phone: me.phone,
          city: me.city,
          state: me.state,
          business: me.business,
        }
      : {},
  );
  const mine = d.listings.filter((l) => l.sellerId === me.id);
  if (screen === "settings")
    return (
      <>
        <Box>
          <Menu
            title={dark ? "Switch to light mode" : "Switch to dark mode"}
            icon={dark ? "sun" : "moon"}
            onPress={toggle}
          />
          <Menu
            title="Change password"
            icon="lock"
            onPress={() => go("password")}
          />
          <Menu
            title="Enable push notifications"
            icon="bell"
            onPress={() =>
              run(async () => {
                await enablePush(me.id);
              })
            }
          />
          <Menu
            title="Disable push notifications"
            icon="bell-off"
            onPress={() =>
              run(async () => {
                await disablePush(me.id);
                Alert.alert("Notifications disabled");
              })
            }
          />
        </Box>
        <Help />
      </>
    );
  const photo = (
    <Pressable
      accessibilityRole="button"
      style={row}
      accessibilityLabel="Change profile photo"
      onPress={() =>
        run(async () => {
          const image = await pick(false, 400);
          if (image) {
            await api("auth/me/photo", { image }, "PUT");
            await refresh();
          }
        })
      }
    >
      <View
        style={{
          width: 76,
          height: 76,
          borderRadius: 38,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: me.color,
        }}
      >
        {me.photoVersion ? (
          <Image
            style={{ width: 76, height: 76, borderRadius: 38 }}
            cachePolicy="none"
            source={{
              uri: origin + "/api/auth/me/photo?v=" + me.photoVersion,
              headers: headers(),
            }}
          />
        ) : (
          <T size={24} bold color="white">
            {me.name
              .split(" ")
              .map((s: string) => s[0])
              .slice(0, 2)
              .join("")
              .toUpperCase()}
          </T>
        )}
      </View>
      {screen === "edit" && (
        <T color={c.accent} bold size={14}>
          Change photo
        </T>
      )}
    </Pressable>
  );
  if (screen === "edit" || screen === "password")
    return (
      <Box>
        {screen === "edit" && photo}
        {Object.entries(
          screen === "edit"
            ? {
                name: "Full name",
                phone: "Mobile number",
                city: "City",
                business: "Business name",
              }
            : { old: "Current password", new: "New password" },
        ).map(([k, label]) => (
          <Input
            key={k}
            label={label}
            secret={screen === "password"}
            value={v[k]}
            set={(x) => set({ ...v, [k]: x })}
          />
        ))}
        {screen === "edit" && (
          <Select
            label="State"
            items={STATES}
            value={v.state}
            set={(state) => set({ ...v, state })}
          />
        )}
        <Btn
          label="Save changes"
          onPress={() =>
            run(async () => {
              await api(
                screen === "edit" ? "auth/me" : "auth/password",
                v,
                screen === "edit" ? "PATCH" : "POST",
              );
              await refresh();
              router.back();
            })
          }
        />
      </Box>
    );
  return (
    <>
      <Box>
        <View style={row}>
          {photo}
          <View style={grow}>
            <View style={{ ...row, flexWrap: "wrap" }}>
              <T bold size={18}>
                {me.name}
              </T>
              <Pressable
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 5, right: 5 }}
                style={{
                  marginLeft: 6,
                  borderRadius: 24,
                  borderColor: c.accent,
                  borderWidth: 1,
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                }}
                onPress={() => go("edit")}
              >
                <T color={c.accent} bold size={11}>
                  Edit profile
                </T>
              </Pressable>
            </View>
            <T dim size={13}>
              {me.email}
            </T>
            <T dim size={12}>
              Member since {date(me.createdAt)}
            </T>
          </View>
        </View>
        <View style={row}>
          {[
            ["Active", mine.filter((l) => l.status === "active").length],
            ["Total views", mine.reduce((n, l) => n + l.views, 0)],
            ["Chats", d.chats.length],
          ].map(([k, v]) => (
            <View
              key={k}
              style={{
                ...grow,
                backgroundColor: c.bg,
                paddingVertical: 12,
                borderRadius: 14,
                alignItems: "center",
              }}
            >
              <T bold size={19}>
                {v}
              </T>
              <T dim size={12}>
                {k}
              </T>
            </View>
          ))}
        </View>
      </Box>
      <Box>
        {[
          ["listings", "My listings", "tag"],
          ["favorites", "Saved", "heart"],
          ["finance", "Finance requests", "credit-card"],
          ["support", "Customer support", "headphones"],
          ["settings", "Settings", "settings"],
        ].map(([key, title, icon]) => (
          <Menu key={key} title={title} icon={icon} onPress={() => go(key)} />
        ))}
        <Menu icon="log-out" title="Log out" onPress={logout} />
      </Box>
    </>
  );
}
export function Loan({ l }: { l: Vehicle }) {
  const { d, run, refresh } = useApp(),
    me = d.user!;
  const [v, set] = useState<RecordData>({
    listingId: l.id,
    mobile: me.phone,
    name: me.name,
    email: me.email,
    city: me.city,
    state: me.state,
  });
  return (
    <>
      <Listing l={l} />
      <Box>
        <T bold size={20}>
          Request finance assistance
        </T>
        {["name", "age", "mobile", "email", "city", "pincode"].map((k) => (
          <Input
            key={k}
            label={k[0].toUpperCase() + k.slice(1)}
            value={v[k]}
            set={(x) => set({ ...v, [k]: x })}
            keyboard={
              ["age", "mobile", "pincode"].includes(k) ? "numeric" : "default"
            }
          />
        ))}
        <Select
          label="State"
          value={v.state}
          items={STATES}
          set={(state) => set({ ...v, state })}
        />
        <T dim size={13}>
          By submitting, you agree that AutoReboot may contact you about
          financing this vehicle. This is an enquiry and does not guarantee
          approval.
        </T>
        <Btn
          label="Submit request"
          onPress={() =>
            run(async () => {
              await api("finance", v);
              await refresh();
              go("finance", {}, true);
            })
          }
        />
      </Box>
    </>
  );
}
const sellPhotos: Record<string, number> = {
  trucks: require("../assets/sell/tata.png"),
  "mini-trucks": require("../assets/sell/mini-truck.webp"),
  tractors: require("../assets/sell/tractor.webp"),
  buses: require("../assets/sell/bus.webp"),
  construction: require("../assets/sell/excavator.webp"),
  farm: require("../assets/sell/harvester.webp"),
  "three-wheeler": require("../assets/sell/three-wheeler.webp"),
};

function SellCategories({ choose }: { choose: (id: string) => void }) {
  const { width, fontScale } = useWindowDimensions();
  const { c } = useApp();
  const space = width / Math.max(1, fontScale);
  const cardWidth = space >= 1000 ? "24%" : space >= 600 ? "32%" : space >= 300 ? "48%" : "100%";
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
      {CATS.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={item.name}
          onPress={() => choose(item.id)}
          style={({ pressed }) => ({
            width: cardWidth,
            backgroundColor: c.card,
            borderRadius: 20,
            borderWidth: 2,
            borderColor: pressed ? c.accent : c.line,
            padding: 10,
            gap: 8,
          })}
        >
          <Image
            source={sellPhotos[item.id]}
            contentFit="contain"
            style={{ width: "100%", aspectRatio: 1.5 }}
          />
          <T bold size={14} style={{ textAlign: "center" }}>
            {item.name}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

export function Sell({ listing }: { listing?: Vehicle }) {
  const { d, run, refresh } = useApp();
  const [v, set] = useState<RecordData>(() =>
    listing
      ? { ...listing }
      : {
          photos: [],
          extras: {},
          negotiable: true,
          highlights: [],
          city: d.user?.city,
          state: d.user?.state,
        },
  );
  const change = (key: string, value: any) =>
    set((old) => ({ ...old, [key]: value }));
  if (!v.category)
    return (
      <>
        <T bold size={22}>
          What are you selling?
        </T>
        <SellCategories choose={(id) => change("category", id)} />
      </>
    );
  const group = v.category === "trucks" ? "trucks/" + v.subtype : v.category;
  const photos: string[] = v.photos;
  const add = (camera: boolean) =>
    run(async () => {
      const image = await pick(camera);
      if (image) change("photos", [...photos, image]);
    });
  function field(f: RecordData) {
    const { key: k, type } = f,
      val = f.builtin ? v[k] : v.extras[k];
    const label =
      (k === "km" && ["construction", "tractors", "farm"].includes(v.category)
        ? "Hours used"
        : f.label) + (f.required ? " *" : "");
    const update = (x: any) =>
      f.builtin ? change(k, x) : change("extras", { ...v.extras, [k]: x });
    if (type === "subtype")
      return (
        <Select
          label={label}
          value={SUBS.find((s) => s.id === val)?.name}
          items={SUBS.map((s) => s.name)}
          set={(x) =>
            set({
              ...v,
              subtype: SUBS.find((s) => s.name === x)?.id,
              brand: "",
            })
          }
        />
      );
    if (type === "photos")
      return (
        <>
          <T bold>
            {label} · {photos.length}/8
          </T>
          <View style={{ ...row, flexWrap: "wrap" }}>
            {photos.map((uri, i) => (
              <Pressable
                key={i}
                onPress={() => update(photos.filter((_, j) => i !== j))}
              >
                <Image
                  source={uri}
                  style={{ width: 88, height: 74, borderRadius: 10 }}
                />
                <T dim size={12}>
                  Remove ×
                </T>
              </Pressable>
            ))}
          </View>
          {photos.length < 8 && (
            <View style={row}>
              <Btn
                icon="camera"
                label="Camera"
                soft
                onPress={() => add(true)}
              />
              <Btn
                icon="image"
                label="Gallery"
                soft
                onPress={() => add(false)}
              />
            </View>
          )}
        </>
      );
    if (type === "toggle")
      return (
        <View style={row}>
          <T style={grow}>{label}</T>
          <Switch value={!!val} onValueChange={update} />
        </View>
      );
    if (type === "checks")
      return (
        <>
          {f.options.map((o: string) => (
            <View style={row} key={o}>
              <T style={grow}>{o}</T>
              <Switch
                value={val.includes(o)}
                onValueChange={(b) =>
                  update(b ? [...val, o] : val.filter((s: string) => s !== o))
                }
              />
            </View>
          ))}
        </>
      );
    if (type === "state" || type === "select")
      return (
        <Select
          label={label}
          items={type === "state" ? STATES : f.options}
          value={val}
          set={update}
        />
      );
    return (
      <>
        {type === "brand" && BRAND_SERIES[group] && (
          <Select
            label="Choose a brand"
            items={BRAND_SERIES[group].map((b) => b[0])}
            value={val}
            set={update}
          />
        )}
        <Input
          label={label}
          placeholder={f.placeholder}
          keyboard={["tyres", "number"].includes(type) ? "numeric" : "default"}
          value={val}
          multi={type === "textarea"}
          set={update}
        />
      </>
    );
  }
  return (
    <>
      <T bold size={22}>
        {CATS.find((c) => c.id === v.category)?.name}
      </T>
      {["vehicle", "details", "media", "pricing"].map((g) => {
        const fields = d.formFields.filter(
          (f) =>
            f.group === g &&
            f.enabled &&
            (f.type !== "subtype" || v.category === "trucks"),
        );
        return fields.length ? (
          <Box key={g}>
            <T bold size={18}>
              {g === "pricing"
                ? "Price & location"
                : g[0].toUpperCase() + g.slice(1)}
            </T>
            {fields.map((f) => (
              <React.Fragment key={f.key}>{field(f)}</React.Fragment>
            ))}
          </Box>
        ) : null;
      })}
      <T dim>
        {listing ? "Saving changes hides this vehicle until the owner approves it again." : "Your vehicle will be visible to buyers after owner approval."}
      </T>
      <Btn
        label={listing ? "Resubmit for review" : "Submit for review"}
        onPress={() =>
          run(async () => {
            const result = await api(
              listing ? "listings/" + listing.id : "listings",
              v,
              listing ? "PATCH" : "POST",
            );
            await refresh();
            go("vehicle", { id: result.listing.id }, true);
          })
        }
      />
    </>
  );
}
