import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.tradefloor.app",
  appName: "TradeFloor",
  webDir: "dist",
  server: {
    androidScheme: "https",
    iosScheme: "https",
  },
  ios: {
    contentInset: "automatic",
    preferredContentMode: "mobile",
    backgroundColor: "#F6F7F9",
    scrollEnabled: true,
  },
  plugins: {
    StatusBar: {
      style: "LIGHT",
      backgroundColor: "#F6F7F9",
    },
    Keyboard: {
      resize: "body",
      style: "LIGHT",
    },
  },
};

export default config;
