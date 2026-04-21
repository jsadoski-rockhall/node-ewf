import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const libewfRoot = join(projectRoot, "references", "libewf");
const vendorLibDir = join(projectRoot, "vendor", "lib");
const vendorBinDir = join(projectRoot, "vendor", "bin");
const isMac = process.platform === "darwin";
const isLinux = process.platform === "linux";

if (!isMac && !isLinux) {
  throw new Error(`Unsupported platform: ${process.platform}`);
}

mkdirSync(vendorLibDir, { recursive: true });
mkdirSync(vendorBinDir, { recursive: true });

const configurePath = join(libewfRoot, "configure");
if (!existsSync(configurePath)) {
  throw new Error(`Missing vendored configure script at ${configurePath}`);
}

const makefilePath = join(libewfRoot, "Makefile");
if (!existsSync(makefilePath)) {
  run("./configure", ["--disable-python", "--disable-nls", "--with-openssl=no"], {
    cwd: libewfRoot,
  });
}

run("make", ["-j4"], { cwd: libewfRoot });

const sharedLibDir = join(libewfRoot, "libewf", ".libs");
const sharedLibs = readdirSync(sharedLibDir)
  .filter((entry) => entry.startsWith("libewf."))
  .filter((entry) => entry.endsWith(isMac ? ".dylib" : ".so") || entry.includes(".so."));

for (const entry of sharedLibs) {
  const source = join(sharedLibDir, entry);
  if (!statSync(source).isFile()) {
    continue;
  }
  const target = join(vendorLibDir, entry);
  copyRealFile(source, target);
  if (isMac) {
    run("install_name_tool", ["-id", `@rpath/${entry}`, target]);
  }
}

if (isMac) {
  const target = join(vendorLibDir, "libewf.dylib");
  copyRealFile(join(sharedLibDir, "libewf.dylib"), target);
  run("install_name_tool", ["-id", "@rpath/libewf.dylib", target]);
} else {
  copyRealFile(join(sharedLibDir, "libewf.so"), join(vendorLibDir, "libewf.so"));
}

for (const toolName of ["ewfacquire", "ewfinfo", "ewfverify"]) {
  const source = join(libewfRoot, "ewftools", ".libs", toolName);
  const target = join(vendorBinDir, toolName);
  cpSync(source, target, { force: true });
  chmodSync(target, 0o755);
  if (isMac) {
    run("install_name_tool", [
      "-change",
      "/usr/local/lib/libewf.3.dylib",
      "@loader_path/../lib/libewf.3.dylib",
      target,
    ]);
  }
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    stdio: "inherit",
    ...options,
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed with exit code ${result.status ?? "unknown"}`,
    );
  }
}

function copyRealFile(source, target) {
  const sourceRealPath = realpathSync(source);

  if (existsSync(target)) {
    rmSync(target, { force: true });
  }

  cpSync(sourceRealPath, target, { force: true });
}
