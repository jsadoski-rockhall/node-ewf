import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const distDir = join(projectRoot, "dist");
const builtAddon = join(projectRoot, "build", "Release", "ewf.node");
const mainPackageDir = join(projectRoot, "packages", "node-ewf");
const platformPackagesRoot = join(projectRoot, "packages", "@node-ewf");
const currentPlatformPackageDir = join(platformPackagesRoot, `${process.platform}-${process.arch}`);

if (!existsSync(distDir)) {
  throw new Error(
    `Missing JS build output at ${distDir}. Run pnpm run build:js and pnpm run build:types first.`,
  );
}

if (!existsSync(builtAddon)) {
  throw new Error(`Missing native addon at ${builtAddon}. Run pnpm run build:native first.`);
}

rmSync(join(mainPackageDir, "dist"), { force: true, recursive: true });
cpSync(distDir, join(mainPackageDir, "dist"), { recursive: true });

for (const packageName of ["darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64"]) {
  rmSync(join(platformPackagesRoot, packageName, "ewf.node"), { force: true });
}

if (!existsSync(currentPlatformPackageDir)) {
  throw new Error(`Unsupported platform package directory: ${currentPlatformPackageDir}`);
}

cpSync(builtAddon, join(currentPlatformPackageDir, "ewf.node"), { force: true });

for (const packageDir of [
  mainPackageDir,
  join(platformPackagesRoot, "darwin-arm64"),
  join(platformPackagesRoot, "darwin-x64"),
  join(platformPackagesRoot, "linux-arm64"),
  join(platformPackagesRoot, "linux-x64"),
]) {
  syncNotices(packageDir);
}

function syncNotices(packageDir) {
  mkdirSync(packageDir, { recursive: true });
  cpSync(join(projectRoot, "references", "libewf", "COPYING"), join(packageDir, "LICENSE.libewf"), {
    force: true,
  });
  cpSync(
    join(projectRoot, "references", "libewf", "COPYING.LESSER"),
    join(packageDir, "LICENSE.libewf.LESSER"),
    { force: true },
  );
  writeFileSync(
    join(packageDir, "NOTICE.md"),
    [
      "# Notices",
      "",
      "`node-ewf` bundles native bindings built against the upstream `libyal/libewf` project.",
      "See `LICENSE.libewf` and `LICENSE.libewf.LESSER` for the upstream license texts included with this package.",
      "",
    ].join("\n"),
  );
}
