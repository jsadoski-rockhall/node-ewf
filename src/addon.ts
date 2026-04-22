import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));

export const binaryPackages = {
  "darwin-arm64": "@node-ewf/darwin-arm64",
  "darwin-x64": "@node-ewf/darwin-x64",
  "linux-arm64": "@node-ewf/linux-arm64",
  "linux-x64": "@node-ewf/linux-x64",
} as const;

export type NativeAddon = {
  checkFileSignature: (filename: string) => boolean;
  getVersion: () => string;
  glob: (filename: string) => string[];
  NativeFileEntry: new (...args: never[]) => object;
  NativeHandle: new () => object;
};

export function resolveBinaryPackage(platform = process.platform, arch = process.arch) {
  const key = `${platform}-${arch}` as keyof typeof binaryPackages;
  const pkg = binaryPackages[key];

  if (!pkg) {
    throw new Error(`Unsupported platform: ${platform}-${arch}`);
  }

  return pkg;
}

export function loadAddon(
  loader: (id: string) => unknown = require,
  platform = process.platform,
  arch = process.arch,
) {
  const pkg = resolveBinaryPackage(platform, arch);

  try {
    return loader(pkg) as NativeAddon;
  } catch (error) {
    if (loader === require) {
      const localBinaryPath = resolveLocalBinaryPath(platform, arch);

      if (localBinaryPath !== null) {
        return loader(localBinaryPath) as NativeAddon;
      }
    }

    if (isModuleNotFoundError(error)) {
      throw new Error(
        `Unable to load node-ewf native addon for ${platform}-${arch}. Missing optional dependency ${pkg}.`,
        { cause: error },
      );
    }
    throw error;
  }
}

function isModuleNotFoundError(error: unknown): error is NodeJS.ErrnoException {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "MODULE_NOT_FOUND"
  );
}

function resolveLocalBinaryPath(platform: string, arch: string) {
  for (const candidate of [
    join(here, "..", "packages", "@node-ewf", `${platform}-${arch}`, "ewf.node"),
    join(here, "..", "..", "@node-ewf", `${platform}-${arch}`, "ewf.node"),
  ]) {
    try {
      require.resolve(candidate);
      return candidate;
    } catch {
      // Keep searching.
    }
  }

  return null;
}

export const addon = loadAddon();
