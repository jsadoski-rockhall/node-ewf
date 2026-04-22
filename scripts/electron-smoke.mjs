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
const smokeDir = mkdtempSync(join(tmpdir(), "node-ewf-electron-smoke-"));

try {
  writeFileSync(
    join(smokeDir, "package.json"),
    JSON.stringify({ name: "node-ewf-electron-smoke", private: true, type: "module" }, null, 2),
  );
  writeFileSync(
    join(smokeDir, "main.mjs"),
    [
      "const mod = await import('node-ewf');",
      "if (typeof mod.get_version() !== 'string') {",
      "  process.exitCode = 1;",
      "}",
      "process.exit();",
      "",
    ].join("\n"),
  );

  spawn("npm", ["install", ...tarballs, "electron@latest"], smokeDir);
  spawn(join(smokeDir, "node_modules", ".bin", "electron"), ["main.mjs"], smokeDir);
} finally {
  rmSync(smokeDir, { force: true, recursive: true });
  for (const tarballPath of tarballs) {
    rmSync(tarballPath, { force: true });
  }
}

function packTarball(cwd) {
  const result = spawn("npm", ["pack", "--json"], cwd, true);
  const packInfo = JSON.parse(result.stdout.trim());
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
