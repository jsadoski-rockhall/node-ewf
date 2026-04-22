import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const mainPackageDir = join(projectRoot, "packages", "node-ewf");
const platformPackageDir = join(
  projectRoot,
  "packages",
  "@node-ewf",
  `${process.platform}-${process.arch}`,
);
const tarballs = [packTarball(mainPackageDir), packTarball(platformPackageDir)];
const smokeDir = mkdtempSync(join(tmpdir(), "node-ewf-pack-smoke-"));

try {
  writeFileSync(
    join(smokeDir, "package.json"),
    JSON.stringify({ name: "node-ewf-pack-smoke", private: true, type: "module" }, null, 2),
  );
  spawn("npm", ["install", ...tarballs], smokeDir);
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
  for (const tarballPath of tarballs) {
    rmSync(tarballPath, { force: true });
  }
}

function packTarball(cwd) {
  const packResult = spawn("npm", ["pack", "--json"], cwd, true);
  const packInfo = JSON.parse(packResult.stdout.trim());
  const tarballName = packInfo[0]?.filename;

  if (!tarballName) {
    throw new Error(`Unable to determine tarball name from npm pack output in ${cwd}.`);
  }

  return join(cwd, tarballName);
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
