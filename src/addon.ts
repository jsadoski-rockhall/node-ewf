import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const addonPath = join(here, "..", "build", "Release", "node_ewf.node");

export type NativeAddon = {
  checkFileSignature: (filename: string) => boolean;
  getVersion: () => string;
  glob: (filename: string) => string[];
  NativeFileEntry: new (...args: never[]) => object;
  NativeHandle: new () => object;
};

export const addon = require(addonPath) as NativeAddon;
