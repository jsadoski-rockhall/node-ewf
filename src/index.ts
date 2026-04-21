import { addon } from "./addon.js";
import { compression_methods, media_flags, media_types } from "./constants.js";
import { coerceError, IOError, MemoryError, ValueError } from "./errors.js";
import {
  assertValidFileObject,
  materializeFileObjects,
  type EwfFileObject,
} from "./file-objects.js";

type NativeFileEntry = {
  get_access_time: () => Date | null;
  get_access_time_as_integer: () => number | null;
  get_creation_time: () => Date | null;
  get_creation_time_as_integer: () => number | null;
  get_entry_modification_time: () => Date | null;
  get_entry_modification_time_as_integer: () => number | null;
  get_hash_value_md5: () => string | null;
  get_hash_value_sha1: () => string | null;
  get_modification_time: () => Date | null;
  get_modification_time_as_integer: () => number | null;
  get_name: () => string | null;
  get_number_of_sub_file_entries: () => number;
  get_offset: () => bigint;
  get_size: () => bigint;
  get_sub_file_entry: (index: number) => NativeFileEntry;
  read_buffer: (size?: number) => Buffer;
  read_buffer_at_offset: (size: number, offset: bigint) => Buffer;
  seek_offset: (offset: bigint, whence: number) => void;
};

type NativeHandle = {
  close: () => void;
  get_bytes_per_sector: () => number;
  get_chunk_size: () => number;
  get_compression_method: () => number;
  get_error_granularity: () => number;
  get_format: () => number;
  get_hash_value: (identifier: string) => string | null;
  get_hash_values: () => Record<string, string>;
  get_header_codepage: () => number;
  get_header_value: (identifier: string) => string | null;
  get_header_values: () => Record<string, string>;
  get_media_flags: () => number;
  get_media_size: () => bigint;
  get_media_type: () => number;
  get_number_of_sectors: () => bigint;
  get_offset: () => bigint;
  get_root_file_entry: () => NativeFileEntry;
  get_sectors_per_chunk: () => number;
  open: (filenames: string[], mode?: string) => void;
  read_buffer: (size?: number) => Buffer;
  read_buffer_at_offset: (size: number, offset: bigint) => Buffer;
  seek_offset: (offset: bigint, whence: number) => void;
  set_header_codepage: (codepage: number) => void;
  signal_abort: () => void;
  write_buffer: (buffer: Buffer) => void;
  write_buffer_at_offset: (buffer: Buffer, offset: bigint) => void;
};

type Cleanup = () => void;

function normalizeMode(mode: string | undefined): string {
  const actualMode = mode ?? "r";
  if (!["r", "rb", "w", "wb", "a", "ab"].includes(actualMode)) {
    throw new ValueError(`unsupported mode: ${actualMode}.`);
  }
  return actualMode;
}

function withNativeErrors<T>(callback: () => T): T {
  try {
    return callback();
  } catch (error) {
    coerceError(error);
  }
}

export class file_entries implements Iterable<file_entry> {
  readonly #getItem: (index: number) => file_entry;
  readonly #length: number;

  constructor(length: number, getItem: (index: number) => file_entry) {
    this.#getItem = getItem;
    this.#length = length;

    return new Proxy(this, {
      get: (target, property, receiver) => {
        if (property === "length") {
          return target.length;
        }
        if (property === Symbol.iterator) {
          return target[Symbol.iterator].bind(target);
        }
        if (property === "at") {
          return target.at.bind(target);
        }
        if (typeof property === "string" && /^\d+$/.test(property)) {
          return target.at(Number(property));
        }
        return Reflect.get(target, property, receiver);
      },
    });
  }

  at(index: number): file_entry | undefined {
    if (index < 0 || index >= this.#length) {
      return undefined;
    }
    return this.#getItem(index);
  }

  get length(): number {
    return this.#length;
  }

  *[Symbol.iterator](): Iterator<file_entry> {
    for (let index = 0; index < this.#length; index += 1) {
      yield this.#getItem(index);
    }
  }
}

export class file_entry {
  readonly #native: NativeFileEntry;

  constructor(nativeFileEntry: NativeFileEntry) {
    this.#native = nativeFileEntry;
  }

  get access_time() {
    return withNativeErrors(() => this.#native.get_access_time());
  }

  get creation_time() {
    return withNativeErrors(() => this.#native.get_creation_time());
  }

  get entry_modification_time() {
    return withNativeErrors(() => this.#native.get_entry_modification_time());
  }

  get md5_hash_value() {
    return withNativeErrors(() => this.#native.get_hash_value_md5());
  }

  get modification_time() {
    return withNativeErrors(() => this.#native.get_modification_time());
  }

  get name() {
    return withNativeErrors(() => this.#native.get_name());
  }

  get number_of_sub_file_entries() {
    return withNativeErrors(() => this.#native.get_number_of_sub_file_entries());
  }

  get sha1_hash_value() {
    return withNativeErrors(() => this.#native.get_hash_value_sha1());
  }

  get size() {
    return withNativeErrors(() => this.#native.get_size());
  }

  get sub_file_entries() {
    return withNativeErrors(
      () =>
        new file_entries(
          this.#native.get_number_of_sub_file_entries(),
          (index) => new file_entry(this.#native.get_sub_file_entry(index)),
        ),
    );
  }

  get_access_time() {
    return this.access_time;
  }

  get_access_time_as_integer() {
    return withNativeErrors(() => this.#native.get_access_time_as_integer());
  }

  get_creation_time() {
    return this.creation_time;
  }

  get_creation_time_as_integer() {
    return withNativeErrors(() => this.#native.get_creation_time_as_integer());
  }

  get_entry_modification_time() {
    return this.entry_modification_time;
  }

  get_entry_modification_time_as_integer() {
    return withNativeErrors(() => this.#native.get_entry_modification_time_as_integer());
  }

  get_hash_value_md5() {
    return this.md5_hash_value;
  }

  get_hash_value_sha1() {
    return this.sha1_hash_value;
  }

  get_modification_time() {
    return this.modification_time;
  }

  get_modification_time_as_integer() {
    return withNativeErrors(() => this.#native.get_modification_time_as_integer());
  }

  get_name() {
    return this.name;
  }

  get_number_of_sub_file_entries() {
    return this.number_of_sub_file_entries;
  }

  get_offset() {
    return withNativeErrors(() => this.#native.get_offset());
  }

  get_size() {
    return this.size;
  }

  get_sub_file_entry(index: number) {
    return withNativeErrors(() => new file_entry(this.#native.get_sub_file_entry(index)));
  }

  read(size?: number) {
    return this.read_buffer(size);
  }

  read_buffer(size?: number) {
    return withNativeErrors(() => this.#native.read_buffer(size));
  }

  read_buffer_at_offset(size: number, offset: bigint) {
    return withNativeErrors(() => this.#native.read_buffer_at_offset(size, offset));
  }

  seek(offset: bigint, whence: number) {
    this.seek_offset(offset, whence);
  }

  seek_offset(offset: bigint, whence: number) {
    withNativeErrors(() => this.#native.seek_offset(offset, whence));
  }

  tell() {
    return this.get_offset();
  }
}

export class handle {
  readonly #native: NativeHandle;
  #cleanup: Cleanup | null = null;

  constructor() {
    this.#native = new addon.NativeHandle() as NativeHandle;
  }

  get bytes_per_sector() {
    return withNativeErrors(() => this.#native.get_bytes_per_sector());
  }

  get chunk_size() {
    return withNativeErrors(() => this.#native.get_chunk_size());
  }

  get compression_method() {
    return withNativeErrors(() => this.#native.get_compression_method());
  }

  get error_granularity() {
    return withNativeErrors(() => this.#native.get_error_granularity());
  }

  get format() {
    return withNativeErrors(() => this.#native.get_format());
  }

  get header_codepage() {
    return withNativeErrors(() => this.#native.get_header_codepage());
  }

  set header_codepage(codepage: number) {
    withNativeErrors(() => this.#native.set_header_codepage(codepage));
  }

  get media_flags() {
    return withNativeErrors(() => this.#native.get_media_flags());
  }

  get media_size() {
    return withNativeErrors(() => this.#native.get_media_size());
  }

  get media_type() {
    return withNativeErrors(() => this.#native.get_media_type());
  }

  get number_of_sectors() {
    return withNativeErrors(() => this.#native.get_number_of_sectors());
  }

  get sectors_per_chunk() {
    return withNativeErrors(() => this.#native.get_sectors_per_chunk());
  }

  close() {
    try {
      withNativeErrors(() => this.#native.close());
    } finally {
      this.#cleanup?.();
      this.#cleanup = null;
    }
  }

  get_bytes_per_sector() {
    return this.bytes_per_sector;
  }

  get_chunk_size() {
    return this.chunk_size;
  }

  get_compression_method() {
    return this.compression_method;
  }

  get_error_granularity() {
    return this.error_granularity;
  }

  get_format() {
    return this.format;
  }

  get_hash_value(identifier: string) {
    return withNativeErrors(() => this.#native.get_hash_value(identifier));
  }

  get_hash_values() {
    return withNativeErrors(() => this.#native.get_hash_values());
  }

  get_header_codepage() {
    return this.header_codepage;
  }

  get_header_value(identifier: string) {
    return withNativeErrors(() => this.#native.get_header_value(identifier));
  }

  get_header_values() {
    return withNativeErrors(() => this.#native.get_header_values());
  }

  get_media_flags() {
    return this.media_flags;
  }

  get_media_size() {
    return this.media_size;
  }

  get_media_type() {
    return this.media_type;
  }

  get_number_of_sectors() {
    return this.number_of_sectors;
  }

  get_offset() {
    return withNativeErrors(() => this.#native.get_offset());
  }

  get_root_file_entry() {
    return withNativeErrors(() => new file_entry(this.#native.get_root_file_entry()));
  }

  get_sectors_per_chunk() {
    return this.sectors_per_chunk;
  }

  open(filenames: readonly string[], mode?: string) {
    this.#cleanup?.();
    this.#cleanup = null;
    withNativeErrors(() => this.#native.open([...filenames], normalizeMode(mode)));
  }

  open_file_objects(fileObjects: readonly EwfFileObject[], mode?: string) {
    const actualMode = normalizeMode(mode);
    if (actualMode !== "r" && actualMode !== "rb") {
      throw new ValueError("open_file_objects currently supports read-only adapters.");
    }
    for (const [index, fileObject] of fileObjects.entries()) {
      assertValidFileObject(fileObject, index);
    }
    this.#cleanup?.();
    const materialized = materializeFileObjects(fileObjects);
    this.#cleanup = materialized.cleanup;

    try {
      withNativeErrors(() => this.#native.open(materialized.filenames, actualMode));
    } catch (error) {
      this.#cleanup?.();
      this.#cleanup = null;
      throw error;
    }
  }

  read(size?: number) {
    return this.read_buffer(size);
  }

  read_buffer(size?: number) {
    return withNativeErrors(() => this.#native.read_buffer(size));
  }

  read_buffer_at_offset(size: number, offset: bigint) {
    return withNativeErrors(() => this.#native.read_buffer_at_offset(size, offset));
  }

  seek(offset: bigint, whence: number) {
    this.seek_offset(offset, whence);
  }

  seek_offset(offset: bigint, whence: number) {
    withNativeErrors(() => this.#native.seek_offset(offset, whence));
  }

  set_header_codepage(codepage: number) {
    this.header_codepage = codepage;
  }

  signal_abort() {
    withNativeErrors(() => this.#native.signal_abort());
  }

  tell() {
    return this.get_offset();
  }

  write(buffer: Buffer) {
    this.write_buffer(buffer);
  }

  write_buffer(buffer: Buffer) {
    withNativeErrors(() => this.#native.write_buffer(buffer));
  }

  write_buffer_at_offset(buffer: Buffer, offset: bigint) {
    withNativeErrors(() => this.#native.write_buffer_at_offset(buffer, offset));
  }
}

export function check_file_signature(filename: string) {
  return withNativeErrors(() => addon.checkFileSignature(filename));
}

export function check_file_signature_file_object(fileObject: EwfFileObject) {
  assertValidFileObject(fileObject, 0);
  const materialized = materializeFileObjects([fileObject]);
  try {
    return check_file_signature(materialized.filenames[0]!);
  } finally {
    materialized.cleanup();
  }
}

export function get_version() {
  return withNativeErrors(() => addon.getVersion());
}

export function glob(filename: string) {
  return withNativeErrors(() => addon.glob(filename));
}

export function open(filenames: readonly string[], mode?: string) {
  const ewfHandle = new handle();
  ewfHandle.open(filenames, mode);
  return ewfHandle;
}

export function open_file_objects(fileObjects: readonly EwfFileObject[], mode?: string) {
  const ewfHandle = new handle();
  ewfHandle.open_file_objects(fileObjects, mode);
  return ewfHandle;
}

export { IOError, MemoryError, ValueError, compression_methods, media_flags, media_types };
export type { EwfFileObject };
