import { createReadStream, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const apkFileName = "Dormies_V1.apk";

// Production serves the APK copied into dist/ by scripts/copy-apk-to-dist.mjs.
// This makes the same download work while running `npm run dev` locally.
function serveApkInDev(): Plugin {
  return {
    name: "serve-dormies-apk",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(`/${apkFileName}`, (req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        const builtApk = resolve("android", "app", "build", "outputs", "apk", "debug", "dormies.apk");
        const committedApk = resolve("downloads", apkFileName);
        const apkPath = existsSync(builtApk) ? builtApk : committedApk;
        if (!existsSync(apkPath)) return next();
        res.setHeader("Content-Type", "application/vnd.android.package-archive");
        res.setHeader("Content-Disposition", `attachment; filename=${apkFileName}`);
        if (req.method === "HEAD") return res.end();
        createReadStream(apkPath).pipe(res);
      });
    },
  };
}

export default defineConfig({ plugins: [react(), serveApkInDev()] });
