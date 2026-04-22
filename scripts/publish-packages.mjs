import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const packageDirs = [
  join(projectRoot, "packages", "@node-ewf", "darwin-arm64"),
  join(projectRoot, "packages", "@node-ewf", "darwin-x64"),
  join(projectRoot, "packages", "@node-ewf", "linux-arm64"),
  join(projectRoot, "packages", "@node-ewf", "linux-x64"),
  join(projectRoot, "packages", "node-ewf"),
];
const npmTag = process.env.NPM_TAG;

assertVersionsMatch(packageDirs);

for (const packageDir of packageDirs) {
  const packageJson = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));

  if (!packageJson.name) {
    throw new Error(`Missing package name in ${packageDir}/package.json`);
  }

  if (packageJson.name.startsWith("@node-ewf/") && !existsSync(join(packageDir, "ewf.node"))) {
    throw new Error(
      `Missing native addon payload in ${packageDir}. Run pnpm run build on the matching platform first.`,
    );
  }

  const args = ["publish"];
  if (npmTag) {
    args.push("--tag", npmTag);
  }

  run("npm", args, packageDir);
}

function assertVersionsMatch(dirs) {
  const versions = new Map();

  for (const dir of dirs) {
    const packageJson = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    versions.set(packageJson.name, packageJson.version);
  }

  const uniqueVersions = new Set(versions.values());
  if (uniqueVersions.size !== 1) {
    throw new Error(
      `Expected every package to share a version, found: ${JSON.stringify(Object.fromEntries(versions), null, 2)}`,
    );
  }
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
  });

  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed with exit code ${result.status ?? "unknown"}`,
    );
  }
}
