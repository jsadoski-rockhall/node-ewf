import { describe, expect, test } from "vitest";

import { loadAddon, resolveBinaryPackage } from "../src/addon.js";

describe("addon loader", () => {
  test("resolves supported platform packages", () => {
    expect(resolveBinaryPackage("darwin", "arm64")).toBe("@node-ewf/darwin-arm64");
    expect(resolveBinaryPackage("darwin", "x64")).toBe("@node-ewf/darwin-x64");
    expect(resolveBinaryPackage("linux", "arm64")).toBe("@node-ewf/linux-arm64");
    expect(resolveBinaryPackage("linux", "x64")).toBe("@node-ewf/linux-x64");
  });

  test("throws on unsupported platform", () => {
    expect(() => resolveBinaryPackage("win32", "x64")).toThrow("Unsupported platform: win32-x64");
  });

  test("throws a clear error when the platform package is missing", () => {
    const missingPackageLoader = Object.assign(
      () => {
        throw Object.assign(new Error("Cannot find module"), { code: "MODULE_NOT_FOUND" });
      },
      { resolve: () => "" },
    ) as (id: string) => unknown;

    expect(() => loadAddon(missingPackageLoader, "linux", "x64")).toThrow(
      "Missing optional dependency @node-ewf/linux-x64",
    );
  });
});
