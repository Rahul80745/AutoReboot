import { Feather } from "@expo/vector-icons";
import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Pressable,
  ScrollView,
  Modal,
  Share,
  Linking,
  Alert,
  useWindowDimensions,
  FlatList,
} from "react-native";
import { Image } from "expo-image";
import { useApp, go } from "./store";
import {
  T,
  Btn,
  Menu,
  Input,
  Select,
  Listing,
  Box,
  Icon,
  Help,
  cover,
  money,
  row,
  grow,
  fallback,
  date,
} from "./ui";
import { api, origin, RecordData, Vehicle } from "./api";
import { CATS, SUBS, STATES, BRAND_SERIES } from "./catalog";
const posters = [
  ["fleet", "Find your next commercial vehicle", "Start browsing", "#/buy"],
  [
    "pickup",
    "Sell your truck to serious buyers",
    "List your vehicle",
    "#/sell",
  ],
  ["freight", "Need help financing a truck?", "Explore trucks", "#/c/trucks"],
  ["quarry", "Talk to tipper sellers", "See tippers", "#/list/trucks/tippers"],
].map(([key, title, buttonText, link]) => ({
  title,
  buttonText,
  link,
  image: origin + "/brand/posters/" + key + ".webp",
}));
export function follow(link: string) {
  if (/^https:\/\//.test(link)) return Linking.openURL(link);
  const [page, id, sub] = link.replace(/^#?\//, "").split("?")[0].split("/");
  if (page === "profile") return go(id || "profile");
  if (page === "c" || page === "list")
    return go("browse", { cat: id, sub: sub || "" });
  const to: Record<string, string> = {
    v: "vehicle",
    buy: "browse",
    chat: "chat",
    search: "search",
    sell: "sell",
    messages: "messages",
    favorites: "favorites",
    notifications: "notifications",
    finance: "loan",
  };
  if (to[page]) go(to[page], { id: id || "" });
  else go("home");
}
function Carousel() {
  const { d, c } = useApp();
  const slides: RecordData[] = d.banners.length
    ? d.banners.map((b, i) => ({
        ...b,
        image: b.hasImage
          ? origin + "/api/banners/" + b.id + "/image?v=" + b.v
          : posters[i % 4].image,
      }))
    : posters;
  const [i, index] = useState(0),
    [w, width] = useState(0),
    ref = useRef<ScrollView>(null);
  useEffect(() => {
    if (w && slides.length > 1) {
      const t = setTimeout(
        () =>
          ref.current?.scrollTo({
            x: ((i + 1) % slides.length) * w,
            animated: true,
          }),
        6000,
      );
      return () => clearTimeout(t);
    }
  }, [w, i, slides.length]);
  return (
    <View
      onLayout={(e) => width(e.nativeEvent.layout.width)}
      style={{
        borderRadius: 24,
        overflow: "hidden",
        backgroundColor: "#0e2041",
      }}
    >
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        ref={ref}
        onMomentumScrollEnd={(e) =>
          index(Math.round(e.nativeEvent.contentOffset.x / w))
        }
      >
        {w > 0 &&
          slides.map((b, k) => (
            <View key={k} style={{ width: w }}>
              <View style={{ padding: 20, gap: 9 }}>
                <T size={11} bold color="#73dcff" style={{ letterSpacing: 2 }}>
                  AUTOREBOOT / 0{k + 1}
                </T>
                <T color="white" size={25} bold lines={3}>
                  {b.title}
                </T>
                {!!b.description && (
                  <T color="#c6d3ed" lines={3}>
                    {b.description}
                  </T>
                )}
                {!!b.link && (
                  <View style={{ alignSelf: "flex-start" }}>
                    <Btn
                      label={b.buttonText || "Explore"}
                      onPress={() => follow(b.link)}
                    />
                  </View>
                )}
              </View>
              <Image
                contentFit="cover"
                contentPosition="right center"
                source={b.image}
                style={{ height: Math.min(290, w * 0.55) }}
              />
            </View>
          ))}
      </ScrollView>
      <View
        style={[
          row,
          {
            position: "absolute",
            left: 14,
            bottom: 13,
            backgroundColor: "#091426b0",
            padding: 7,
            borderRadius: 15,
            gap: 6,
          },
        ]}
      >
        {slides.map((_, n) => (
          <Pressable
            key={n}
            accessibilityLabel={"Slide " + (n + 1)}
            hitSlop={3}
            onPress={() => {
              index(n);
              ref.current?.scrollTo({ x: n * w });
            }}
            style={{
              height: 7,
              width: n === i ? 22 : 7,
              borderRadius: 9,
              backgroundColor: n === i ? "#ff3962" : "#ffffff88",
            }}
          />
        ))}
      </View>
    </View>
  );
}
export function Home() {
  const { d, c } = useApp();
  const fresh = d.listings.filter((l) => l.status === "active").slice(0, 5);
  return (
    <>
      <Pressable onPress={() => go("search")}>
        <Box style={{ ...row, padding: 8 }}>
          <Icon name="search" label="Search" onPress={() => go("search")} />
          <T dim style={grow}>
            Search vehicles…
          </T>
          <Icon
            name="sliders"
            label="Filters"
            active
            onPress={() => go("search", { filters: "yes" })}
          />
        </Box>
      </Pressable>
      <Carousel />
      <View style={row}>
        <T bold size={19} style={grow}>
          Browse by type
        </T>
        <Pressable onPress={() => go("browse")}>
          <T color={c.accent} bold>
            All types ›
          </T>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 10 }}
      >
        {CATS.map((item) => (
          <Pressable
            key={item.id}
            onPress={() => go("browse", { cat: item.id })}
          >
            <Box style={{ padding: 9, width: 122, height: 130, gap: 6 }}>
              <Image
                source={fallback(item.id)}
                contentFit="contain"
                style={{ height: 70 }}
              />
              <T bold size={13} style={{ textAlign: "center" }}>
                {item.name}
              </T>
            </Box>
          </Pressable>
        ))}
      </ScrollView>
      <View style={row}>
        {["Buy", "Sell"].map((x, i) => (
          <Pressable
            key={x}
            style={grow}
            onPress={() => go(i ? "sell" : "browse")}
          >
            <Box style={{ gap: 5 }}>
              <T bold color={i ? "#1caa68" : c.accent} size={22}>
                {x} <Feather name="arrow-up-right" size={17} />
              </T>
              <T dim size={13}>
                {i ? "List your vehicle" : "Find a vehicle"}
              </T>
            </Box>
          </Pressable>
        ))}
      </View>
      {fresh.length > 0 && (
        <>
          <T bold size={19}>
            Recently uploaded
          </T>
          {fresh.map((l) => (
            <Listing key={l.id} l={l} />
          ))}
        </>
      )}
      <T bold size={19}>
        Browse trucks by type
      </T>
      <Box>
        {SUBS.map((s) => (
          <Menu
            key={s.id}
            title={s.name}
            photo={brandArt("trucks/" + s.id, "Tata")}
            sub={s.desc}
            onPress={() => go("browse", { cat: "trucks", sub: s.id })}
          />
        ))}
      </Box>
      <Help />
    </>
  );
}
function brandArt(group: string, name: string) {
  return (
    origin +
    "/brand/vehicles/" +
    group +
    "/" +
    name.toLowerCase().replaceAll(" ", "-") +
    ".png"
  );
}
export function Browse({ p }: { p: RecordData }) {
  const { d } = useApp();
  const { cat, sub } = p,
    key = cat === "trucks" ? cat + "/" + sub : cat;
  const brands = BRAND_SERIES[key];
  const items = !cat ? CATS : SUBS;
  const list = d.listings.filter(
    (l) =>
      l.status === "active" &&
      (!cat || l.category === cat) &&
      (!sub || l.subtype === sub),
  );
  return (
    <>
      <T bold size={25}>
        {SUBS.find((s) => s.id === sub)?.name ||
          CATS.find((s) => s.id === cat)?.name ||
          "Choose a vehicle type"}
      </T>
      <Btn
        label={"View all vehicles (" + list.length + ")"}
        onPress={() => go("search", { cat: cat || "", sub: sub || "" })}
      />
      {brands
        ? brands.map(([brand, models]) => (
            <Box key={brand}>
              <Menu
                title={brand}
                photo={brandArt(key, brand)}
                sub={models.replaceAll(",", " · ")}
                onPress={() => go("search", { cat, sub: sub || "", brand })}
              />
            </Box>
          ))
        : items.map((item) => (
            <Box key={item.id}>
              <Menu
                title={item.name}
                photo={
                  cat
                    ? brandArt("trucks/" + item.id, "Tata")
                    : fallback(item.id)
                }
                sub={
                  list.filter((l) => (cat ? l.subtype : l.category) === item.id)
                    .length + " vehicles"
                }
                onPress={() =>
                  go("browse", cat ? { cat, sub: item.id } : { cat: item.id })
                }
              />
            </Box>
          ))}
    </>
  );
}
export function Search({ p }: { p: RecordData }) {
  const { d } = useApp();
  const [q, query] = useState(""),
    [f, filter] = useState<RecordData>({ ...p }),
    [more, show] = useState(!!p.filters),
    [limit, raise] = useState(25);
  const list = d.listings.filter(
    (l) =>
      l.status === "active" &&
      [l.title, l.city, l.brand, l.model, l.state, l.category]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase().trim()) &&
      (!f.cat || l.category === f.cat) &&
      ["subtype", "brand", "state", "fuel", "emission", "tyres"].every((k) => {
        const v = f[k === "subtype" ? "sub" : k];
        return !v || String(l[k]) === v;
      }) &&
      (!f.min || l.price >= +f.min) &&
      (!f.max || l.price <= +f.max) &&
      (!f.year || l.year >= +f.year),
  );
  if (f.sort)
    list.sort((a, b) =>
      f.sort === "Lowest price" ? a.price - b.price : b.price - a.price,
    );
  const set = (k: string) => (v: string) => filter({ ...f, [k]: v });
  return (
    <>
      <Input
        placeholder="Search brand, vehicle or city"
        value={q}
        set={query}
      />
      <View style={row}>
        <View style={grow}>
          <Btn
            soft
            icon="sliders"
            label={more ? "Hide filters" : "Filters"}
            onPress={() => show(!more)}
          />
        </View>
        <Btn
          label="Reset"
          soft
          onPress={() => {
            filter({});
            query("");
          }}
        />
      </View>
      {more && (
        <Box>
          <Select
            label="Category"
            items={["", ...CATS.map((c) => c.name)]}
            value={CATS.find((c) => c.id === f.cat)?.name}
            set={(v) =>
              filter({
                ...f,
                cat: CATS.find((c) => c.name === v)?.id,
                brand: "",
                sub: "",
              })
            }
          />
          {f.cat === "trucks" && (
            <Select
              label="Truck type"
              items={["", ...SUBS.map((s) => s.name)]}
              value={SUBS.find((s) => s.id === f.sub)?.name}
              set={(v) =>
                filter({
                  ...f,
                  sub: SUBS.find((s) => s.name === v)?.id,
                  brand: "",
                })
              }
            />
          )}
          <Select
            label="Brand"
            items={[
              "",
              ...new Set([
                ...Object.values(BRAND_SERIES)
                  .flat()
                  .map((x) => x[0]),
                ...d.listings.map((l) => l.brand),
              ]),
            ]}
            value={f.brand}
            set={set("brand")}
          />
          <View style={row}>
            {["min", "max"].map((k) => (
              <View key={k} style={grow}>
                <Input
                  label={k === "min" ? "Min ₹" : "Max ₹"}
                  keyboard="numeric"
                  value={f[k]}
                  set={set(k)}
                />
              </View>
            ))}
          </View>
          <Input
            label="From year"
            keyboard="numeric"
            value={f.year}
            set={set("year")}
          />
          {Object.entries({
            state: STATES,
            fuel: ["Diesel", "CNG", "Petrol", "Electric"],
            tyres: ["3", "4", "6", "10", "12", "14", "16", "18", "20", "22"],
            emission: ["BS-IV", "BS-VI", "BS-III", "Zero Emission"],
            sort: ["Lowest price", "Highest price"],
          }).map(([k, items]) => (
            <Select
              key={k}
              label={k[0].toUpperCase() + k.slice(1)}
              items={["", ...items]}
              set={set(k)}
              value={f[k]}
            />
          ))}
          <Btn
            label={"Show " + list.length + " results"}
            onPress={() => show(false)}
          />
        </Box>
      )}
      <T bold size={18}>
        {list.length} vehicles{" "}
        {f.brand || f.sub || f.cat
          ? "· " + [f.cat, f.sub, f.brand].filter(Boolean).join(" / ")
          : ""}
      </T>
      {list.slice(0, limit).map((l) => (
        <Listing key={l.id} l={l} />
      ))}
      {list.length > limit && (
        <Btn label="Load more" onPress={() => raise(limit + 25)} />
      )}
      {!list.length && (
        <Box>
          <T bold>No matching listings yet</T>
          <T dim>Try a different search or list your own vehicle.</T>
          <Btn label="Sell a vehicle" onPress={() => go("sell")} />
        </Box>
      )}
    </>
  );
}
export function VehicleView({ l }: { l: Vehicle }) {
  const { d, c, run, refresh } = useApp(),
    [full, expand] = useState(false),
    [index, set] = useState(0),
    [w, width] = useState(0);
  const screen = useWindowDimensions(),
    pics = l.photos.length ? l.photos : [cover(l)],
    saved = d.favorites.includes(l.id),
    mine = l.sellerId === d.user?.id,
    user = d.users.find((u) => u.id === l.sellerId);
  const pending = l.status === "pending";
  const reviewing = pending && d.user?.role === "owner";
  const visible = (k: string) => reviewing || !d.layoutHidden.includes(k);
  const review = (approve: boolean) => Alert.alert(
    approve ? "Approve listing?" : "Remove submission?",
    approve ? "Buyers will see this vehicle immediately." : "This vehicle will remain hidden and the seller will be notified.",
    [{ text: "Cancel", style: "cancel" }, {
      text: approve ? "Approve" : "Remove",
      onPress: reviewDecision(approve),
    }],
  );
  function reviewDecision(approve: boolean) {
    return () => run(async () => {
      await api("owner/listings/" + l.id, {
        status: approve ? "active" : "removed", reviewedAt: l.updatedAt,
      }, "PATCH");
      await refresh();
      go("owner", {}, true);
    });
  }
  useEffect(() => {
    api("listings/" + l.id + "/view", {}).catch(() => {});
  }, [l.id]);
  const action = (fn: () => Promise<void>) => () =>
    d.user ? run(fn) : go("login");
  const gallery = (size: number, large = false) => (
    <FlatList
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      initialScrollIndex={large ? index : 0}
      getItemLayout={(_, i) => ({ length: size, offset: size * i, index: i })}
      onMomentumScrollEnd={(e) => {
        if (!large) set(Math.round(e.nativeEvent.contentOffset.x / size));
      }}
      data={pics}
      keyExtractor={(_, i) => String(i)}
      renderItem={({ item }) => (
        <Pressable onPress={() => expand(!large)}>
          <Image
            source={item}
            style={{ width: size, height: large ? screen.height : size * 0.71 }}
            contentFit="contain"
          />
        </Pressable>
      )}
    />
  );
  const update = async (path: string, b?: RecordData) => {
    await api("listings/" + l.id + path, b, b ? "POST" : "DELETE");
    await refresh();
    if (!b) go("listings", {}, true);
  };
  return (
    <>
      <View
        onLayout={(e) => width(e.nativeEvent.layout.width)}
        style={{
          borderRadius: 23,
          backgroundColor: c.card,
          overflow: "hidden",
        }}
      >
        {w > 0 && gallery(w)}
      </View>
      <Modal visible={full} onRequestClose={() => expand(false)}>
        <View style={{ backgroundColor: "#050a16", flex: 1 }}>
          {full && gallery(screen.width, true)}
          <View style={{ position: "absolute", top: 55, right: 20 }}>
            <Icon label="Close" name="x" onPress={() => expand(false)} />
          </View>
        </View>
      </Modal>
      <View style={row}>
        <T style={grow} dim>
          {index + 1} / {pics.length} · Tap to enlarge
        </T>
        {!pending && visible("share") && (
          <Icon
            label="Share"
            name="share"
            onPress={() =>
              Share.share({ message: l.title + " " + origin + "/#/v/" + l.id })
            }
          />
        )}
        {!pending && <Icon
          label="Save"
          name="heart"
          active={saved}
          onPress={action(async () => {
            await api("favorites/" + l.id + "/toggle", {});
            await refresh();
          })}
        />}
      </View>
      <T size={24} bold>
        {l.title}
      </T>
      <T bold size={26} color={c.accent}>
        {money(l.price)} {pending ? "· Pending review" : l.status !== "active" ? "· " + l.status : ""}
      </T>
      <T dim>
        {[
          l.year,
          visible("location") && l.city,
          visible("location") && l.state,
          l.negotiable && "Negotiable",
          visible("views") && l.views + " views",
        ]
          .filter(Boolean)
          .join("  ·  ")}
      </T>
      {pending && <Box>
        <T bold>Pending review</T>
        <T dim>{reviewing ? "Check the photos and details before publishing." : "Only you and the owner can see this vehicle until it is approved."}</T>
      </Box>}
      {mine ? (
        <>
          {l.status !== "removed" && <Btn label="Edit listing" onPress={() => go("sell", { id: l.id })} />}
          {!pending && l.status !== "removed" && (
            <Btn
              soft
              label={l.status === "active" ? "Mark sold" : "Mark available"}
              onPress={action(() =>
                update("/status", {
                  status: l.status === "active" ? "sold" : "active",
                }),
              )}
            />
          )}
          <Btn
            soft
            label="Delete listing"
            onPress={() =>
              Alert.alert("Delete listing?", "This cannot be undone.", [
                { text: "Cancel" },
                {
                  text: "Delete",
                  style: "destructive",
                  onPress: action(() => update("")),
                },
              ])
            }
          />
        </>
      ) : (
        <>
          {visible("seller") && user && (
            <Box>
              <Menu
                icon="user"
                title={user.name + (user.verified ? " ✓" : "")}
                sub={user.business || "View seller listings"}
                onPress={() => go("seller", { id: user.id })}
              />
            </Box>
          )}
          {d.user?.role !== "owner" && visible("chat") && (
            <Btn
              icon="message-circle"
              label="Chat with seller"
              onPress={action(async () => {
                const chat = await api("chats", { listingId: l.id });
                await refresh();
                go("chat", { id: chat.id });
              })}
            />
          )}
          {visible("finance") && l.status === "active" && (
            <Btn
              soft
              icon="credit-card"
              label="Check finance options"
              onPress={() => go("loan", { id: l.id })}
            />
          )}
        </>
      )}
      {visible("details") && (
        <Box>
          <T bold size={18}>
            Vehicle details
          </T>
          {Object.entries({
            brand: "Brand",
            model: "Model",
            year: "Year",
            regNo: "Registration",
            km: ["farm", "construction", "tractors"].includes(l.category)
              ? "Hours"
              : "Kilometres",
            tyres: "Tyres",
            engine: "Engine",
            fuel: "Fuel",
            transmission: "Transmission",
            load: "Capacity",
            emission: "Emission",
            power: "Power",
            body: "Body type",
          }).map(
            ([k, label]) =>
              visible(
                "row_" + (k === "km" ? "usage" : k === "regNo" ? "reg" : k),
              ) &&
              !!String(l[k] ?? "") && (
                <View key={k} style={row}>
                  <T style={grow} dim>
                    {label}
                  </T>
                  <T bold style={grow}>
                    {l[k]}
                  </T>
                </View>
              ),
          )}
          {visible("row_custom") &&
            d.formFields
              .filter(
                (f) => !f.builtin && f.enabled && l.extras?.[f.key] != null,
              )
              .map((f) => (
                <T key={f.key}>
                  {f.label} · {String(l.extras[f.key])}
                </T>
              ))}
        </Box>
      )}
      {visible("highlights") && l.highlights.length > 0 && (
        <T>{l.highlights.join("  ·  ")}</T>
      )}
      {visible("description") && !!l.description && <T>{l.description}</T>}
      {reviewing && (
        <Box>
          <Btn label="Approve" onPress={() => review(true)} />
          <Btn soft label="Remove submission" onPress={() => review(false)} />
        </Box>
      )}
      {visible("posted") && (
        <T dim>
          {l.id} · {date(l.createdAt)}
        </T>
      )}
      {visible("similar") &&
        d.listings
          .filter(
            (v) =>
              v.category === l.category &&
              v.id !== l.id &&
              v.status === "active",
          )
          .slice(0, 3)
          .map((v) => <Listing key={v.id} l={v} />)}
    </>
  );
}
