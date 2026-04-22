import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const libtoolFile = join(projectRoot, "references", "libewf", "libewf", ".libs", "libewf.la");
const staticLibrary = join(projectRoot, "references", "libewf", "libewf", ".libs", "libewf.a");
const libtoolContents = readFileSync(libtoolFile, "utf8");
const dependencyMatch = libtoolContents.match(/^dependency_libs='([^']*)'$/m);

if (!dependencyMatch) {
  throw new Error(`Unable to determine libewf dependency_libs from ${libtoolFile}`);
}

const dependencyLibs = dependencyMatch[1]
  .trim()
  .split(/\s+/)
  .filter(Boolean)
  .filter((token) => token !== "-ldl" || process.platform !== "darwin");

process.stdout.write([staticLibrary, ...dependencyLibs].join(" "));
