import { copyFile, stat } from "node:fs/promises";
import { resolve } from "node:path";

// Single source of truth: the APK built into the Android project.
// Vercel has no Android build output, so fall back to the committed copy.
const builtApk = resolve("android", "app", "build", "outputs", "apk", "debug", "Dormies.apk");
const committedApk = resolve("downloads", "Dormies.apk");
const webDownload = resolve("dist", "Dormies.apk");

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

const apkSource = (await exists(builtApk)) ? builtApk : committedApk;
if (await exists(apkSource)) {
  await copyFile(apkSource, webDownload);
  console.log(`Copied ${apkSource} to ${webDownload}`);
} else {
  console.warn(`No APK found at ${builtApk} or ${committedApk}; the landing page download will be unavailable until one is provided.`);
}
