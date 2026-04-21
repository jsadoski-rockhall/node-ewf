import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

import { check_file_signature, handle } from "../src/index.js";
import { fixturePath } from "./helpers.js";

describe("write mode", () => {
  test("creates a minimal EWF image that libewf tools can inspect", () => {
    const dir = mkdtempSync(join(tmpdir(), "node-ewf-write-"));
    const target = join(dir, "roundtrip");
    const ewfHandle = new handle();
    const payload = Buffer.from("node-ewf");

    try {
      ewfHandle.open([target], "w");
      ewfHandle.write_buffer(payload);
      ewfHandle.close();

      const output = join(dir, "roundtrip.E01");
      expect(check_file_signature(output)).toBe(true);

      const info = execFileSync(fixturePath("vendor", "bin", "ewfinfo"), [output], {
        encoding: "utf8",
      });
      expect(info).toContain("Media size");

      const verify = execFileSync(fixturePath("vendor", "bin", "ewfverify"), [output], {
        encoding: "utf8",
      });
      expect(verify).toContain("ewfverify: SUCCESS");
    } finally {
      try {
        ewfHandle.close();
      } catch {
        // Best-effort cleanup after test failures.
      }
      rmSync(dir, { force: true, recursive: true });
    }
  });
});
