import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
const checkOnly = process.argv.includes("--check");
const manifests = [
  "manifest.json",
  "plugin.json",
  ".codex-plugin/plugin.json",
  "claude/plugin/.claude-plugin/plugin.json",
];

const lockPath = path.join(root, "package-lock.json");
const lock = JSON.parse(await fs.readFile(lockPath, "utf8"));
if (lock.version !== version || lock.packages?.[""]?.version !== version) {
  if (checkOnly) {
    throw new Error(`package-lock.json does not match package.json version ${version}`);
  }
  lock.version = version;
  lock.packages[""].version = version;
  await fs.writeFile(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`package-lock.json: ${version}`);
}

for (const relative of manifests) {
  const file = path.join(root, relative);
  const manifest = JSON.parse(await fs.readFile(file, "utf8"));
  if (manifest.version === version) continue;
  if (checkOnly) {
    throw new Error(`${relative} declares ${manifest.version}; package.json declares ${version}`);
  }
  manifest.version = version;
  await fs.writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`${relative}: ${manifest.version}`);
}
