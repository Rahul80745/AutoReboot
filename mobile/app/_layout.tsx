import React from "react";
import { Stack } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Provider } from "../src/store";
export default function Layout() {
  return (
    <SafeAreaProvider>
      <Provider>
        <Stack
          screenOptions={{ headerShown: false, animation: "slide_from_right" }}
        />
      </Provider>
    </SafeAreaProvider>
  );
}
