import fs from "node:fs";
import { pathToFileURL } from "node:url";

export function isMain(moduleUrl) {
  const entry = process.argv[1];
  if (!entry) return false;
  if (pathToFileURL(entry).href === moduleUrl) return true;
  try {
    return pathToFileURL(fs.realpathSync(entry)).href === moduleUrl;
  } catch (err) {
    if (err.code === "ENOENT" || err.code === "ENOTDIR") return false;
    throw err;
  }
}

export function flagValue(args, index) {
  const value = args[index + 1];
  if (value === undefined || value.startsWith("--") || value === "-h") {
    throw new Error(`Flag ${args[index]} requires a value.`);
  }
  return value;
}
