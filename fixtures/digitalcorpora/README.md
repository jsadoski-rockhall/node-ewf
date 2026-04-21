# Digital Corpora Fixtures

Public fixture samples downloaded on April 21, 2026 for local `node-ewf` development.

These are intended as:
- Small public EWF samples for smoke tests and API parity work.
- Stable local paths for Vitest fixtures.
- Inputs we can later use to derive additional generated fixtures.

## Sources

### `nps-2014-usb-non-deterministic`

Source page:
- https://digitalcorpora.org/corpora/disk-images/nps-2014-usb-nondeterministic/

Bucket listing:
- https://downloads.digitalcorpora.org/corpora/drives/nps-2014-usb-non-deterministic/

Files:
- `linux-dc3dd-first.E01`
  - URL: `https://downloads.digitalcorpora.org/corpora/drives/nps-2014-usb-non-deterministic/linux-dc3dd-first.E01`
  - Size: `10117021`
  - SHA-256: `c473e88868c26423bb908f7cb4feede8c015c2730492c42ad4cfc0d682a452b5`
- `linux-dc3dd-second.E01`
  - URL: `https://downloads.digitalcorpora.org/corpora/drives/nps-2014-usb-non-deterministic/linux-dc3dd-second.E01`
  - Size: `10124960`
  - SHA-256: `8605323ecce6a1c237f2ab219e6d1ed0e3a134443c63870d96cde47e16fef3b0`
- `windows-ftkimager-first.E01`
  - URL: `https://downloads.digitalcorpora.org/corpora/drives/nps-2014-usb-non-deterministic/windows-ftkimager-first.E01`
  - Size: `10625491`
  - SHA-256: `d423e721ef568202462f4d030c46348b67e19b481db326344ffc1431006082e0`
- `windows-ftkimager-second.E01`
  - URL: `https://downloads.digitalcorpora.org/corpora/drives/nps-2014-usb-non-deterministic/windows-ftkimager-second.E01`
  - Size: `10506818`
  - SHA-256: `c5673d46f036be68acddb86a7710c25fc51b203410dd5d4edb0dcc98bf1e4d65`

### `nps-2009-canon2`

Source page:
- https://digitalcorpora.org/corpora/disk-images/

Bucket listing:
- https://downloads.digitalcorpora.org/corpora/drives/nps-2009-canon2/

Files:
- `nps-2009-canon2-gen1.E01`
  - URL: `https://downloads.digitalcorpora.org/corpora/drives/nps-2009-canon2/nps-2009-canon2-gen1.E01`
  - Size: `29678014`
  - SHA-256: `043d8014b646021fc9f6037155c6c7c44b8e918570d14f062606228f1c79c578`

## Notes

- The `nps-2014-usb-non-deterministic` set is especially useful for open/read/seek/metadata tests with very small files.
- The `nps-2009-canon2` sample gives us a second public corpus with different content characteristics.
- We have not added large multi-segment public fixtures yet. If needed, we can generate a small segmented fixture locally from one of these samples once the libewf tooling is built.
