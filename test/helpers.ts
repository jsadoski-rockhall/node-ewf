import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { EwfFileObject } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "..");

export function fixturePath(...segments: string[]) {
  return resolve(projectRoot, ...segments);
}

export function createFileObjectAdapter(filename: string): EwfFileObject {
  const fd = openSync(filename, "r");
  const size = BigInt(fstatSync(fd).size);

  return {
    close() {
      closeSync(fd);
    },
    getSize() {
      return size;
    },
    read(buffer, offset, length, position) {
      return readSync(fd, buffer, offset, length, Number(position));
    },
  };
}
