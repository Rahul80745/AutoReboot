import React, { useEffect, useRef } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function Intro({ close }: { close: () => void }) {
  const { width, height } = useWindowDimensions(),
    insets = useSafeAreaInsets();
  const w = Math.min(width * 0.89, height * 0.8, 630),
    h = (w * 230) / 900;
  const time = useRef(new Animated.Value(0)).current;
  const range = (inputRange: number[], outputRange: number[]) =>
    time.interpolate({ inputRange, outputRange, extrapolate: "clamp" });
  useEffect(() => {
    let disposed = false;
    const motion = Animated.timing(time, {
      toValue: 4700,
      duration: 4700,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    const timer = setTimeout(close, 5500);
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduced) => {
        if (disposed) return;
        if (reduced) return close();
        motion.start(({ finished }) => {
          if (finished && !disposed) close();
        });
      });
    return () => {
      disposed = true;
      clearTimeout(timer);
      motion.stop();
    };
  }, [time, close]);
  const mark = w * 0.33;
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: "#0a1b3b",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 100,
          opacity: range([3800, 4700], [1, 0]),
        },
      ]}
    >
      <View style={{ width: w, height: h }}>
        <Animated.View
          style={{
            position: "absolute",
            width: mark,
            height: h,
            transform: [
              {
                translateX: range(
                  [0, 725, 920, 1940, 2520],
                  [-width * 0.8, w * 0.36, w * 0.335, w * 0.335, 0],
                ),
              },
              { scale: range([0, 980, 1830, 2520], [1, 1.5, 1.5, 1]) },
            ],
          }}
        >
          {[0, 1, 2].map((i) => (
            <Animated.View
              key={i}
              style={{
                position: "absolute",
                top: h * (0.42 + i * 0.14),
                right: mark * 0.96,
                width: mark * (0.65 - i * 0.12),
                height: 2,
                backgroundColor: "#69cdff",
                opacity: range([0, 340, 880], [0, 0.8, 0]),
              }}
            />
          ))}
          <Animated.View
            style={{
              position: "absolute",
              left: mark * 0.31,
              top: h * 0.02,
              width: mark * 0.2,
              height: mark * 0.2,
              borderRadius: mark,
              borderColor: "#ffb345",
              borderWidth: 1.5,
              opacity: range([1100, 1290, 1850], [0, 1, 0]),
              transform: [{ scale: range([1100, 1850], [0.1, 4]) }],
            }}
          />
          <Animated.Image
            source={require("../assets/mark.png")}
            resizeMode="contain"
            style={{ width: mark, height: h }}
          />
        </Animated.View>
        <View
          style={{
            position: "absolute",
            left: w * 0.35,
            width: w * 0.65,
            height: h,
            overflow: "hidden",
          }}
        >
          <Animated.Image
            source={require("../assets/logo-dark-full.png")}
            style={{
              width: w,
              height: h,
              left: -w * 0.35,
              opacity: range([2360, 3050], [0, 1]),
              transform: [{ translateY: range([2360, 3050], [h * 0.32, 0]) }],
            }}
          />
          <Animated.View
            style={{
              position: "absolute",
              bottom: 0,
              width: "100%",
              height: 2,
              backgroundColor: "#12b5ff",
              transform: [{ scaleX: range([2800, 3380], [0, 1]) }],
            }}
          />
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={close}
        style={{
          position: "absolute",
          bottom: insets.bottom + 20,
          right: 20,
          paddingHorizontal: 22,
          paddingVertical: 13,
          borderRadius: 24,
          borderWidth: 1,
          borderColor: "#ffffff60",
        }}
      >
        <Text style={{ color: "white", fontWeight: "600" }}>Skip ›</Text>
      </Pressable>
    </Animated.View>
  );
}
