import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const addonBinary = join(projectRoot, "build", "Release", "node_ewf.node");
const bundledLibrary =
  process.platform === "darwin"
    ? join(projectRoot, "vendor", "lib", "libewf.dylib")
    : join(projectRoot, "vendor", "lib", "libewf.so");

if (!(existsSync(addonBinary) && existsSync(bundledLibrary))) {
  run(process.execPath, [join(projectRoot, "scripts", "build-libewf.mjs")]);
  run(process.execPath, [
    join(projectRoot, "node_modules", "node-gyp", "bin", "node-gyp.js"),
    "rebuild",
  ]);
}

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed with exit code ${result.status ?? "unknown"}`,
    );
  }
}
