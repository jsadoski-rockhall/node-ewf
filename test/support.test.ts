import { describe, expect, test } from "vitest";

import {
  IOError,
  ValueError,
  check_file_signature,
  check_file_signature_file_object,
  compression_methods,
  get_version,
  glob,
  handle,
  media_flags,
  media_types,
  open,
} from "../src/index.js";
import { createFileObjectAdapter, fixturePath } from "./helpers.js";

const testSource = fixturePath("fixtures", "generated", "ewf1", "tiny-zero-e01.E01");

describe("support functions", () => {
  test("get_version", () => {
    expect(get_version()).toBeTruthy();
  });

  test("check_file_signature", () => {
    expect(check_file_signature(testSource)).toBe(true);
  });

  test("check_file_signature_file_object", () => {
    const adapter = createFileObjectAdapter(testSource);
    try {
      expect(check_file_signature_file_object(adapter)).toBe(true);
    } finally {
      adapter.close?.();
    }
  });
});

describe("module exports", () => {
  test("exports constants", () => {
    expect(compression_methods.NONE).toBe(0);
    expect(media_flags.PHYSICAL).toBe(0x02);
    expect(media_types.FIXED).toBe(0x01);
  });

  test("module open helper", () => {
    const ewfHandle = open(glob(testSource));
    ewfHandle.close();
  });
});

describe("handle", () => {
  test("signal_abort", () => {
    const ewfHandle = new handle();
    ewfHandle.signal_abort();
  });

  test("open", () => {
    const ewfHandle = new handle();
    ewfHandle.open(glob(testSource));
    ewfHandle.close();
    expect(() => ewfHandle.open(undefined as never)).toThrow(TypeError);
  });

  test("open_file_objects", () => {
    const ewfHandle = new handle();
    const adapter = createFileObjectAdapter(testSource);

    try {
      ewfHandle.open_file_objects([adapter]);
      expect(() => ewfHandle.open_file_objects([adapter])).toThrow(IOError);
      ewfHandle.close();
      expect(() => ewfHandle.open_file_objects(undefined as never)).toThrow(TypeError);
    } finally {
      adapter.close?.();
    }
  });

  test("open_close cycles", () => {
    const ewfHandle = new handle();
    const filenames = glob(testSource);
    ewfHandle.open(filenames);
    ewfHandle.close();
    ewfHandle.open(filenames);
    ewfHandle.close();

    const adapter = createFileObjectAdapter(testSource);
    try {
      ewfHandle.open_file_objects([adapter]);
      ewfHandle.close();
      ewfHandle.open_file_objects([adapter]);
      ewfHandle.close();
    } finally {
      adapter.close?.();
    }
  });

  test("read_buffer", () => {
    const ewfHandle = new handle();
    ewfHandle.open(glob(testSource));

    const mediaSize = ewfHandle.get_media_size();
    if (mediaSize < 4096n) {
      ewfHandle.seek_offset(0n, 0);
      const data = ewfHandle.read_buffer();
      expect(data.length).toBe(Number(mediaSize));
    }

    ewfHandle.seek_offset(0n, 0);
    const firstChunk = ewfHandle.read_buffer(4096);
    expect(firstChunk.length).toBe(Number(mediaSize < 4096n ? mediaSize : 4096n));

    if (mediaSize > 8n) {
      ewfHandle.seek_offset(-8n, 2);
      expect(ewfHandle.read_buffer(4096).length).toBe(8);
      expect(ewfHandle.read_buffer(4096).length).toBe(0);
    }

    expect(() => ewfHandle.read_buffer(-1)).toThrow(ValueError);
    ewfHandle.close();
    expect(() => ewfHandle.read_buffer(4096)).toThrow(IOError);
  });

  test("read_buffer_file_object", () => {
    const ewfHandle = new handle();
    const adapter = createFileObjectAdapter(testSource);

    try {
      ewfHandle.open_file_objects([adapter]);
      const mediaSize = ewfHandle.get_media_size();
      const data = ewfHandle.read_buffer(4096);
      expect(data.length).toBe(Number(mediaSize < 4096n ? mediaSize : 4096n));
      ewfHandle.close();
    } finally {
      adapter.close?.();
    }
  });

  test("read_buffer_at_offset", () => {
    const ewfHandle = new handle();
    ewfHandle.open(glob(testSource));

    const mediaSize = ewfHandle.get_media_size();
    expect(ewfHandle.read_buffer_at_offset(4096, 0n).length).toBe(
      Number(mediaSize < 4096n ? mediaSize : 4096n),
    );

    if (mediaSize > 8n) {
      expect(ewfHandle.read_buffer_at_offset(4096, mediaSize - 8n).length).toBe(8);
      expect(ewfHandle.read_buffer_at_offset(4096, mediaSize + 8n).length).toBe(0);
    }

    expect(() => ewfHandle.read_buffer_at_offset(-1, 0n)).toThrow(ValueError);
    expect(() => ewfHandle.read_buffer_at_offset(4096, -1n)).toThrow(ValueError);
    ewfHandle.close();
    expect(() => ewfHandle.read_buffer_at_offset(4096, 0n)).toThrow(IOError);
  });

  test("seek_offset", () => {
    const ewfHandle = new handle();
    ewfHandle.open(glob(testSource));

    const mediaSize = ewfHandle.get_media_size();
    ewfHandle.seek_offset(16n, 0);
    expect(ewfHandle.get_offset()).toBe(16n);
    ewfHandle.seek_offset(16n, 1);
    expect(ewfHandle.get_offset()).toBe(32n);
    ewfHandle.seek_offset(-16n, 1);
    expect(ewfHandle.get_offset()).toBe(16n);

    if (mediaSize > 16n) {
      ewfHandle.seek_offset(-16n, 2);
      expect(ewfHandle.get_offset()).toBe(mediaSize - 16n);
    }

    ewfHandle.seek_offset(16n, 2);
    expect(ewfHandle.get_offset()).toBe(mediaSize + 16n);

    expect(() => ewfHandle.seek_offset(-1n, 0)).toThrow(IOError);
    expect(() => ewfHandle.seek_offset(-32n - mediaSize, 1)).toThrow(IOError);
    expect(() => ewfHandle.seek_offset(-32n - mediaSize, 2)).toThrow(IOError);
    expect(() => ewfHandle.seek_offset(0n, -1)).toThrow(IOError);
    ewfHandle.close();
    expect(() => ewfHandle.seek_offset(16n, 0)).toThrow(IOError);
  });

  test("seek_offset_file_object", () => {
    const ewfHandle = new handle();
    const adapter = createFileObjectAdapter(testSource);

    try {
      ewfHandle.open_file_objects([adapter]);
      expect(ewfHandle.get_offset()).toBe(0n);
      ewfHandle.seek_offset(16n, 0);
      expect(ewfHandle.get_offset()).toBe(16n);
      ewfHandle.close();
    } finally {
      adapter.close?.();
    }
  });

  test("metadata getters", () => {
    const ewfHandle = new handle();
    ewfHandle.open(glob(testSource));

    expect(typeof ewfHandle.get_media_size()).toBe("bigint");
    expect(typeof ewfHandle.media_size).toBe("bigint");
    expect(typeof ewfHandle.get_sectors_per_chunk()).toBe("number");
    expect(typeof ewfHandle.sectors_per_chunk).toBe("number");
    expect(typeof ewfHandle.get_bytes_per_sector()).toBe("number");
    expect(typeof ewfHandle.bytes_per_sector).toBe("number");
    expect(typeof ewfHandle.get_number_of_sectors()).toBe("bigint");
    expect(typeof ewfHandle.number_of_sectors).toBe("bigint");
    expect(typeof ewfHandle.get_chunk_size()).toBe("number");
    expect(typeof ewfHandle.chunk_size).toBe("number");
    expect(typeof ewfHandle.get_error_granularity()).toBe("number");
    expect(typeof ewfHandle.error_granularity).toBe("number");
    expect(typeof ewfHandle.get_compression_method()).toBe("number");
    expect(typeof ewfHandle.compression_method).toBe("number");
    expect(typeof ewfHandle.get_media_type()).toBe("number");
    expect(typeof ewfHandle.media_type).toBe("number");
    expect(typeof ewfHandle.get_media_flags()).toBe("number");
    expect(typeof ewfHandle.media_flags).toBe("number");
    expect(typeof ewfHandle.get_format()).toBe("number");
    expect(typeof ewfHandle.format).toBe("number");
    expect(typeof ewfHandle.get_header_codepage()).toBe("number");
    expect(typeof ewfHandle.header_codepage).toBe("number");
    expect(ewfHandle.get_header_values()).toBeTypeOf("object");
    expect(ewfHandle.get_hash_values()).toBeTypeOf("object");
    ewfHandle.close();
  });
});
