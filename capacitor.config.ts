import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.dormies.app",
  appName: "Dormies",
  webDir: "dist",
  server: {
    androidScheme: "https",
  },
};

export default config;
