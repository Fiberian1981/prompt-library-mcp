import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDistributionFile } from "./distribution-files.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, ".agents", "plugins", "plugins", "prompt-library");

await fs.rm(target, { recursive: true, force: true });
await fs.mkdir(path.join(target, ".codex-plugin"), { recursive: true });
await fs.mkdir(path.join(target, "server"), { recursive: true });
await fs.cp(path.join(root, "assets"), path.join(target, "assets"), { recursive: true, filter: source => isDistributionFile(path.relative(root, source)) });
await fs.cp(path.join(root, "skills"), path.join(target, "skills"), { recursive: true, filter: source => isDistributionFile(path.relative(root, source)) });
await fs.copyFile(path.join(root, ".codex-plugin", "plugin.json"), path.join(target, ".codex-plugin", "plugin.json"));
await fs.copyFile(path.join(root, ".mcp.json"), path.join(target, ".mcp.json"));
for (const file of ["plugin.json", "mcp.json"]) await fs.copyFile(path.join(root, file), path.join(target, file));
await fs.copyFile(path.join(root, "server", "local.js"), path.join(target, "server", "local.js"));
await fs.copyFile(path.join(root, "server", "prompt-library.html"), path.join(target, "server", "prompt-library.html"));

console.log(`Codex plugin packaged at ${target}`);
