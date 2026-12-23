import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.dormies.app",
  appName: "Dormies: Shared Living, Made Simpler",
  webDir: "dist",
  server: {
    androidScheme: "https",
  },
};

export default config;
