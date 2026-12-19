const { spawnSync } = require("node:child_process");
const electronVersion = require("electron/package.json").version;
const npmCli = process.env.npm_execpath;

if (!npmCli) {
  console.error("npm_execpath is unavailable; run this script through npm.");
  process.exit(1);
}

const result = spawnSync(
  process.execPath,
  [
    npmCli,
    "rebuild",
    "better-sqlite3",
    "--runtime=electron",
    `--target=${electronVersion}`,
    "--dist-url=https://electronjs.org/headers",
    "--build-from-source",
  ],
  {
    stdio: "inherit",
    env: process.env,
  },
);

if (result.error) {
  console.error("Could not start the native module rebuild:", result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
