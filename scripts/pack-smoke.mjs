import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const packResult = spawn("npm", ["pack", "--json"], projectRoot, true);
const packInfo = JSON.parse(packResult.stdout.trim());
const tarballName = packInfo[0]?.filename;

if (!tarballName) {
  throw new Error("Unable to determine tarball name from npm pack output.");
}

const tarballPath = join(projectRoot, tarballName);
const smokeDir = mkdtempSync(join(tmpdir(), "node-ewf-pack-smoke-"));

try {
  writeFileSync(
    join(smokeDir, "package.json"),
    JSON.stringify({ name: "node-ewf-pack-smoke", private: true, type: "module" }, null, 2),
  );
  spawn("npm", ["install", tarballPath], smokeDir);
  const importCheck = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      "const mod = await import('node-ewf'); if (typeof mod.get_version() !== 'string') { process.exit(1); }",
    ],
    smokeDir,
    true,
  );
  if (importCheck.status !== 0) {
    throw new Error("Packed module failed to import cleanly.");
  }
} finally {
  rmSync(smokeDir, { force: true, recursive: true });
  rmSync(tarballPath, { force: true });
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
