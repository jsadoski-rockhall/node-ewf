# Generated Fixtures

Deterministic local fixtures created on April 21, 2026 for fast Node API and Vitest work.

## Layout

- `raw/`
  - Source raw images with known content markers.
- `ewf1/`
  - EWF1 / EnCase 6 fixtures generated from the raw images.
- `ewf2/`
  - EWF2 / EnCase 7 fixtures generated from the raw images using the vendored upstream `libewf` build in `references/libewf`.

## Raw Inputs

### `raw/tiny-zero.raw`

- Size: `51200` bytes
- Sectors: `100`
- SHA-256: `eed664f5b33e0242e927dfadddd10eae1f8d4b4abec7cc2f8ad0ffd48ded65d9`
- Known marker at byte `0`: `NODE-EWF-FIXTURE-TINY\n`

### `raw/patterned-2m.raw`

- Size: `2097152` bytes
- Sectors: `4096`
- SHA-256: `9c3c35711da0506517a20cc1fe82da2862961b0521069bc32ed9b472d636cb9a`
- Known markers:
  - Byte `0`: `NODE-EWF-FIXTURE-PATTERNED\n`
  - Sector `100`: `SECTOR-000100\n`
  - Sector `1024`: `SECTOR-001024\n`
  - Sector `2048`: `SECTOR-002048\n`
  - Sector `4095`: `SECTOR-004095\n`

## EWF1 / EnCase 6

### `ewf1/tiny-zero-e01.E01`

- Embedded format: `EnCase 6`
- Segments: `1`
- SHA-256: `b9eb32aea84876d2f86bbcd2136e5545d0d935e63d6a100e301baa7b967c0901`

### `ewf1/patterned-2m-e01.E01` + `.E02` + `.E03`

- Embedded format: `EnCase 6`
- Segments: `3`
- Segment size target used during generation: `1048576`
- SHA-256:
  - `E01`: `5368c8369241adc5f6368b6fd7b8539d95e1a753312e60ef884a883d5ab1a4d3`
  - `E02`: `25899514716f0a312833f969699b7730dad8fde8d7a38135caf2643abef28efb`
  - `E03`: `19d6bda2d88b65c7e10f37246f70361272870064d398bd9158559aeb6ec4e078`

## EWF2 / EnCase 7

### `ewf2/tiny-zero-ex01.E01`

- Embedded format: `EnCase 7`
- Segments: `1`
- SHA-256: `71bd1407b2c3e7166090b14374457d9d0c7cd3a5968df8974ceb7791d6c02ea0`

### `ewf2/patterned-2m-ex01.E01` + `.E02` + `.E03`

- Embedded format: `EnCase 7`
- Segments: `3`
- Segment size target used during generation: `1048576`
- SHA-256:
  - `E01`: `74596ebb1976beade9283ccd3de7833c73695a56f4abb4e9035642e03b6655d2`
  - `E02`: `bda1f6b7276fdd998563b59cf2c006e21b9e2dbf6807d7a2530875520e4f87e0`
  - `E03`: `3322136157434b61cfa8d5c9cb4c225b7e6eee867299a8c2c9c03d0bd41de856`

## Notes

- The `ewf2/` fixtures were generated with the vendored upstream `libewf` toolchain, not the Homebrew formula. The Homebrew formula available on this machine is older and fell back from `encase7` to `encase6`.
- Even for embedded `EnCase 7` output, `libewf` generated segment filenames with `.E01`, `.E02`, and `.E03` suffixes. The authoritative format check is `ewfinfo`, not the filename suffix.
- The `patterned-2m` fixtures are intentionally just over the 1 MiB minimum segment size, so they exercise multi-segment open/glob behavior without becoming large test assets.
