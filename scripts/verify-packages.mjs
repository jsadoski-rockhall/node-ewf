import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const currentPlatformPackageDir = join(
  projectRoot,
  "packages",
  "@node-ewf",
  `${process.platform}-${process.arch}`,
);
const builtAddon = join(currentPlatformPackageDir, "ewf.node");

if (!existsSync(builtAddon)) {
  throw new Error(`Missing packaged native addon at ${builtAddon}. Run pnpm run build first.`);
}

verifyLinkedLibraries(builtAddon);
verifyPackContents(join(projectRoot, "packages", "node-ewf"), [
  "dist/",
  "README.md",
  "NOTICE.md",
  "LICENSE.libewf",
  "LICENSE.libewf.LESSER",
  "package.json",
]);
verifyPackContents(currentPlatformPackageDir, [
  "ewf.node",
  "README.md",
  "NOTICE.md",
  "LICENSE.libewf",
  "LICENSE.libewf.LESSER",
  "package.json",
]);

function verifyLinkedLibraries(addonPath) {
  const command = process.platform === "darwin" ? "otool" : "ldd";
  const args = process.platform === "darwin" ? ["-L", addonPath] : [addonPath];
  const result = spawn(command, args, projectRoot, true);
  const output = result.stdout;

  if (/libewf\.(dylib|so)/.test(output)) {
    throw new Error(
      `Expected ${addonPath} to be statically linked against libewf, but found:\n${output}`,
    );
  }
}

function verifyPackContents(cwd, allowedPaths) {
  const result = spawn("npm", ["pack", "--json", "--dry-run"], cwd, true);
  const packInfo = JSON.parse(result.stdout.trim());
  const files = packInfo[0]?.files?.map((entry) => entry.path) ?? [];

  for (const file of files) {
    if (!allowedPaths.some((allowedPath) => file === allowedPath || file.startsWith(allowedPath))) {
      throw new Error(`Unexpected packed file ${file} in ${cwd}`);
    }
  }
}

function spawn(command, args, cwd, capture = false) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: capture ? "utf8" : undefined,
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
  });

  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed with exit code ${result.status ?? "unknown"}`,
    );
  }

  return result;
}
