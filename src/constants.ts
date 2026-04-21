export const compression_methods = Object.freeze({
  BZIP2: 2,
  DEFLATE: 1,
  NONE: 0,
});

export const media_flags = Object.freeze({
  FASTBLOC: 0x04,
  PHYSICAL: 0x02,
  TABLEAU: 0x08,
});

export const media_types = Object.freeze({
  FIXED: 0x01,
  MEMORY: 0x10,
  OPTICAL: 0x03,
  REMOVABLE: 0x00,
  SINGLE_FILES: 0x0e,
});
