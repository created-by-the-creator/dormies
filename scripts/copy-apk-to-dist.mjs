import { copyFile, stat } from "node:fs/promises";
import { resolve } from "node:path";

// Prefer the APK produced by the Android build so the landing page always
// serves the real app we compile. Vercel has no Android build output, so fall
// back to the committed copy kept in downloads/.
const builtApk = resolve("android", "app", "build", "outputs", "apk", "debug", "dormies.apk");
const alternateBuiltApk = resolve("android", "app", "build", "outputs", "apk", "debug", "app-debug.apk");
const committedApk = resolve("downloads", "Dormies_V1.apk");
const webDownload = resolve("dist", "Dormies_V1.apk");

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

const apkSource = (await exists(builtApk)) ? builtApk : (await exists(alternateBuiltApk)) ? alternateBuiltApk : committedApk;
if (await exists(apkSource)) {
  await copyFile(apkSource, webDownload);
  console.log(`Copied ${apkSource} to ${webDownload}`);
} else {
  console.warn(`No APK found at ${builtApk} or ${committedApk}; the landing page download will be unavailable until one is provided.`);
}
