#!/usr/bin/env node
// The interface development loop: the API from this checkout's CLI and the
// Vite dev server that proxies `/api` to it. Either process stopping ends the
// other, so Ctrl+C on the pair never leaves a stray server behind.
//
// Everything after `--` goes to `refino web` (`pnpm dev -- --root ../proj`);
// a `--port` also moves the Vite proxy, which reads REFINO_WEB_PORT when it
// loads its config.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(repo, "packages", "cli", "bin", "refino.js");
const ui = path.join(repo, "packages", "ui");
const uiRequire = createRequire(path.join(ui, "package.json"));
const vite = path.join(
  path.dirname(uiRequire.resolve("vite/package.json")),
  uiRequire("vite/package.json").bin.vite,
);

const local = process.platform === "win32" ? "refino.exe" : "refino";
const localBinary = path.join(repo, "target", "debug", local);

const passthrough = process.argv.slice(2).filter((arg, index) => !(index === 0 && arg === "--"));
const portFlag = passthrough.indexOf("--port");
const apiPort = portFlag >= 0 ? passthrough[portFlag + 1] : undefined;

const children = [];
let stopping = false;

function launch(args, env, name, cwd = repo) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: "inherit",
  });
  child.on("exit", (code, signal) => {
    if (stopping) return;
    stopping = true;
    for (const other of children) {
      if (other !== child && other.exitCode === null) other.kill();
    }
    process.exitCode = code ?? (signal === null ? 0 : 1);
  });
  children.push(child);
  return child;
}

console.log(
  `api: http://127.0.0.1:${apiPort ?? 5649}   ui (hmr): http://localhost:5173   ctrl+c stops both`,
);

// The checkout runs its own build while one exists; a released install still
// resolves through the platform package.
launch(
  [cli, "web", ...passthrough],
  fs.existsSync(localBinary) && process.env.REFINO_BINARY_PATH === undefined
    ? { REFINO_BINARY_PATH: localBinary }
    : {},
  "api",
);
launch([vite], apiPort === undefined ? {} : { REFINO_WEB_PORT: String(apiPort) }, "ui", ui);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stopping = true;
    for (const child of children) {
      if (child.exitCode === null) child.kill();
    }
    process.exit(0);
  });
}
