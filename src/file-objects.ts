import { closeSync, mkdtempSync, openSync, rmSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ValueError } from "./errors.js";

export type EwfFileObject = {
  close?: () => void;
  getSize: () => bigint;
  read: (buffer: Buffer, offset: number, length: number, position: bigint) => number;
};

export type MaterializedFileObjects = {
  cleanup: () => void;
  filenames: string[];
};

export function assertValidFileObject(
  fileObject: unknown,
  index: number,
): asserts fileObject is EwfFileObject {
  if (!fileObject || typeof fileObject !== "object") {
    throw new TypeError(`file_objects[${index}] must be an object.`);
  }
  const maybeFileObject = fileObject as Partial<EwfFileObject>;
  if (typeof maybeFileObject.read !== "function") {
    throw new TypeError(
      `file_objects[${index}] must provide read(buffer, offset, length, position).`,
    );
  }
  if (typeof maybeFileObject.getSize !== "function") {
    throw new TypeError(`file_objects[${index}] must provide getSize().`);
  }
  if (maybeFileObject.close !== undefined && typeof maybeFileObject.close !== "function") {
    throw new TypeError(`file_objects[${index}].close must be a function when provided.`);
  }
}

export function materializeFileObjects(
  fileObjects: readonly EwfFileObject[],
): MaterializedFileObjects {
  const root = mkdtempSync(join(tmpdir(), "node-ewf-"));
  const filenames: string[] = [];

  try {
    for (const [index, fileObject] of fileObjects.entries()) {
      assertValidFileObject(fileObject, index);
      const filename = join(
        root,
        `segment.${String(index + 1).padStart(2, "0")}.E${String(index + 1).padStart(2, "0")}`,
      );
      writeFileObject(filename, fileObject);
      filenames.push(filename);
    }
  } catch (error) {
    rmSync(root, { force: true, recursive: true });
    throw error;
  }

  return {
    cleanup() {
      rmSync(root, { force: true, recursive: true });
    },
    filenames,
  };
}

function writeFileObject(filename: string, fileObject: EwfFileObject) {
  const fd = openSync(filename, "w");
  const size = fileObject.getSize();

  if (size < 0n) {
    throw new ValueError("file object size cannot be negative.");
  }

  try {
    const chunk = Buffer.allocUnsafe(1024 * 1024);
    let position = 0n;

    while (position < size) {
      const remaining = size - position;
      const length = Number(
        remaining > BigInt(chunk.byteLength) ? BigInt(chunk.byteLength) : remaining,
      );
      const bytesRead = fileObject.read(chunk, 0, length, position);

      if (!Number.isInteger(bytesRead) || bytesRead < 0 || bytesRead > length) {
        throw new ValueError(
          "file object read() must return a byte count within the requested range.",
        );
      }
      if (bytesRead === 0) {
        throw new ValueError("file object read() returned 0 before reaching getSize().");
      }

      writeSync(fd, chunk, 0, bytesRead);
      position += BigInt(bytesRead);
    }
  } finally {
    closeSync(fd);
  }
}
