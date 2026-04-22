import { chmodSync, cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const libewfRoot = join(projectRoot, "references", "libewf");
const vendorBinDir = join(projectRoot, "vendor", "bin");
const isMac = process.platform === "darwin";
const isLinux = process.platform === "linux";

if (!isMac && !isLinux) {
  throw new Error(`Unsupported platform: ${process.platform}`);
}

rmSync(join(projectRoot, "vendor", "lib"), { force: true, recursive: true });
rmSync(vendorBinDir, { force: true, recursive: true });
mkdirSync(vendorBinDir, { recursive: true });

const configurePath = join(libewfRoot, "configure");
if (!existsSync(configurePath)) {
  throw new Error(`Missing vendored configure script at ${configurePath}`);
}

if (existsSync(join(libewfRoot, "Makefile"))) {
  run("make", ["distclean"], { cwd: libewfRoot });
}

if (!existsSync(join(libewfRoot, "Makefile.in"))) {
  run("./autogen.sh", [], { cwd: libewfRoot });
}

run(
  "./configure",
  [
    "--enable-static",
    "--disable-shared",
    "--enable-static-executables",
    "--disable-python",
    "--disable-nls",
    "--with-openssl=no",
  ],
  {
    cwd: libewfRoot,
  },
);

run("make", ["-j4"], { cwd: libewfRoot });

const staticLibrary = join(libewfRoot, "libewf", ".libs", "libewf.a");
if (!existsSync(staticLibrary)) {
  throw new Error(`Expected static libewf archive at ${staticLibrary}`);
}

for (const toolName of ["ewfacquire", "ewfinfo", "ewfverify"]) {
  const source = existsSync(join(libewfRoot, "ewftools", ".libs", toolName))
    ? join(libewfRoot, "ewftools", ".libs", toolName)
    : join(libewfRoot, "ewftools", toolName);
  const target = join(vendorBinDir, toolName);
  cpSync(source, target, { force: true });
  chmodSync(target, 0o755);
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
