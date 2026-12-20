import React, { useState } from "react";
import {
  Text,
  View,
  Pressable,
  TextInput,
  StyleSheet,
  ScrollView,
  Modal,
  KeyboardTypeOptions,
  Linking,
  Platform,
  Alert,
} from "react-native";
import { FontAwesome, Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Picker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { useApp, go } from "./store";
import { origin, Vehicle } from "./api";
import { art } from "./catalog";
export const row = {
  flexDirection: "row",
  alignItems: "center",
  gap: 10,
} as const;
export const grow = { flex: 1, minWidth: 0 };
export const money = (n: number) => "₹" + Number(n).toLocaleString("en-IN");
export const date = (n: number) =>
  new Date(n).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const fallback = (cat: string) =>
  origin + "/brand/vehicles/" + (art[cat] || "lorry") + ".webp";
export const cover = (l: Vehicle) => l.photos?.[0] || fallback(l.category);
export function T({
  children,
  size = 15,
  bold = false,
  dim = false,
  color,
  style,
  lines,
}: {
  children: React.ReactNode;
  size?: number;
  bold?: boolean;
  dim?: boolean;
  color?: string;
  style?: any;
  lines?: number;
}) {
  const { c } = useApp();
  return (
    <Text
      numberOfLines={lines}
      style={[
        {
          color: color || (dim ? c.muted : c.ink),
          fontSize: size,
          lineHeight: Math.ceil(size * 1.32),
          fontWeight: bold ? "700" : "400",
          letterSpacing: size >= 21 ? -0.65 : 0,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export function Box({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: any;
}) {
  const { c } = useApp();
  return (
    <View
      style={[
        {
          backgroundColor: c.card,
          borderRadius: 20,
          padding: 16,
          gap: 12,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: c.line,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function Icon({
  name,
  onPress,
  label,
  active = false,
}: {
  name: any;
  onPress: () => void;
  label: string;
  active?: boolean;
}) {
  const { c } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={{
        backgroundColor: active ? c.tint : c.card,
        borderRadius: 22,
        padding: 10,
      }}
    >
      <Feather name={name} size={20} color={active ? c.accent : c.ink} />
    </Pressable>
  );
}
export function Btn({
  label,
  onPress,
  soft = false,
  icon,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  soft?: boolean;
  icon?: any;
  disabled?: boolean;
}) {
  const { c, busy } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({
        ...row,
        backgroundColor: soft ? c.tint : "#e3154a",
        paddingHorizontal: 17,
        minHeight: 46,
        borderRadius: 24,
        justifyContent: "center",
        opacity: pressed || disabled || busy ? 0.62 : 1,
      })}
    >
      {icon && (
        <Feather name={icon} size={17} color={soft ? c.accent : "white"} />
      )}
      <T bold color={soft ? c.accent : "white"}>
        {label}
      </T>
    </Pressable>
  );
}
export function Menu({
  title,
  sub,
  icon = "chevron-right",
  onPress,
  photo,
}: {
  title: string;
  sub?: string;
  icon?: any;
  onPress: () => void;
  photo?: string;
}) {
  const { c } = useApp();
  return (
    <Pressable onPress={onPress} style={[row, { paddingVertical: 10 }]}>
      {photo ? (
        <Image
          source={photo}
          contentFit="contain"
          style={{ width: 96, height: 68 }}
        />
      ) : (
        <View
          style={{ padding: 11, borderRadius: 14, backgroundColor: c.tint }}
        >
          <Feather name={icon} size={18} color={c.accent} />
        </View>
      )}
      <View style={grow}>
        <T bold size={16}>
          {title}
        </T>
        {!!sub && (
          <T dim size={13} lines={2}>
            {sub}
          </T>
        )}
      </View>
      <Feather name="chevron-right" size={19} color={c.muted} />
    </Pressable>
  );
}
export function Input({
  label,
  value,
  set,
  keyboard,
  secret,
  multi,
  placeholder,
}: {
  label?: string;
  value?: any;
  set: (v: string) => void;
  keyboard?: KeyboardTypeOptions;
  secret?: boolean;
  multi?: boolean;
  placeholder?: string;
}) {
  const { c } = useApp();
  const [show, toggle] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label && (
        <T bold size={13}>
          {label}
        </T>
      )}
      <View
        style={[
          row,
          {
            backgroundColor: c.bg,
            borderColor: c.line,
            borderWidth: 1,
            borderRadius: 15,
            paddingHorizontal: 13,
          },
        ]}
      >
        <TextInput
          accessibilityLabel={label || placeholder}
          placeholder={placeholder}
          value={String(value ?? "")}
          onChangeText={set}
          keyboardType={keyboard}
          secureTextEntry={secret && !show}
          autoCapitalize="none"
          autoCorrect={false}
          multiline={multi}
          placeholderTextColor={c.muted}
          style={[
            grow,
            {
              fontSize: 16,
              color: c.ink,
              minHeight: multi ? 96 : 48,
              paddingVertical: 10,
            },
          ]}
        />
        {secret && (
          <Icon
            name={show ? "eye-off" : "eye"}
            label="Toggle password"
            onPress={() => toggle(!show)}
          />
        )}
      </View>
    </View>
  );
}
export function Select({
  label,
  items,
  value,
  set,
}: {
  label: string;
  items: string[];
  value?: string;
  set: (v: string) => void;
}) {
  const { c } = useApp();
  const [open, show] = useState(false);
  return (
    <>
      <Pressable onPress={() => show(true)} style={{ gap: 6 }}>
        <T bold size={13}>
          {label}
        </T>
        <View
          style={[
            row,
            {
              padding: 13,
              borderRadius: 14,
              backgroundColor: c.bg,
              borderWidth: 1,
              borderColor: c.line,
            },
          ]}
        >
          <T style={grow} dim={!value}>
            {value || "Choose"}
          </T>
          <Feather name="chevron-down" size={18} color={c.muted} />
        </View>
      </Pressable>
      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => show(false)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "#09132688",
          }}
        >
          <Box style={{ maxHeight: "80%", paddingBottom: 38 }}>
            <View style={row}>
              <T style={grow} bold size={20}>
                {label}
              </T>
              <Icon name="x" label="Close" onPress={() => show(false)} />
            </View>
            <ScrollView>
              {items.map((item) => (
                <Pressable
                  key={item}
                  style={{
                    padding: 15,
                    borderBottomColor: c.line,
                    borderBottomWidth: 1,
                  }}
                  onPress={() => {
                    set(item);
                    show(false);
                  }}
                >
                  <T bold={item === value}>{item || "Any"}</T>
                </Pressable>
              ))}
            </ScrollView>
          </Box>
        </View>
      </Modal>
    </>
  );
}
export async function pick(camera = false, size = 1200) {
  if (camera && !(await Picker.requestCameraPermissionsAsync()).granted)
    throw Error("Allow camera access in Settings.");
  const launch = camera
    ? Picker.launchCameraAsync
    : Picker.launchImageLibraryAsync;
  const result = await launch({
    mediaTypes: ["images"],
    quality: 0.92,
    allowsEditing: size === 400,
    aspect: [1, 1],
  });
  if (result.canceled) return;
  const { uri, width, height } = result.assets[0];
  const out = await manipulateAsync(
    uri,
    Math.max(width, height) > size
      ? [{ resize: width > height ? { width: size } : { height: size } }]
      : [],
    { compress: 0.74, format: SaveFormat.JPEG, base64: true },
  );
  if (!out.base64 || out.base64.length > 1450000)
    throw Error("Please choose a smaller photo.");
  return "data:image/jpeg;base64," + out.base64;
}
export function Listing({ l }: { l: Vehicle }) {
  const { c } = useApp();
  return (
    <Pressable onPress={() => go("vehicle", { id: l.id })}>
      <Box style={{ ...row, padding: 10 }}>
        <Image
          source={cover(l)}
          style={{
            width: "39%",
            height: 116,
            borderRadius: 13,
            backgroundColor: c.bg,
          }}
          contentFit={l.photos.length ? "cover" : "contain"}
        />
        <View style={[grow, { gap: 5 }]}>
          <T size={16} lines={2} bold>
            {l.title}
          </T>
          <T bold size={18} color={c.accent}>
            {money(l.price)}
          </T>
          <T dim size={12}>
            {l.year} • {l.city}
          </T>
          <T dim size={12}>
            {l.status === "active" ? l.state : l.status.toUpperCase()}
          </T>
        </View>
      </Box>
    </Pressable>
  );
}
export function Help() {
  const { run, c } = useApp();
  const links = [
    [
      "whatsapp",
      "WhatsApp",
      "#128C58",
      "https://wa.me/919963082782?text=" +
        encodeURIComponent(
          "Hi, I need some information about AutoReboot. Could you please help me?",
        ),
    ],
    ["envelope-o", "Email", "#2177ce", "mailto:Autoreboot01@gmail.com"],
    [
      "instagram",
      "Instagram",
      "#cf397d",
      "https://www.instagram.com/autoreboot.in/",
    ],
    ["comments-o", "Customer support", c.accent, ""],
  ] as const;
  return (
    <Box>
      <T bold style={{ textAlign: "center" }}>
        Contact AutoReboot
      </T>
      <View style={{ ...row, justifyContent: "center", flexWrap: "wrap" }}>
        {links.map(([icon, label, color, url]) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: color + "18",
            }}
            onPress={() =>
              url ? run(() => Linking.openURL(url)) : go("support")
            }
          >
            <FontAwesome name={icon} size={24} color={color} />
          </Pressable>
        ))}
      </View>
    </Box>
  );
}
