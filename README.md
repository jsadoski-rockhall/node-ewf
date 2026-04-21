# node-ewf

`node-ewf` is a Node 24+ ESM package that mirrors the low-level `pyewf` surface on top of vendored `libewf`.

This project is built on top of the upstream [`libewf`](https://github.com/libyal/libewf/) work by Joachim Metz and the libyal project. `node-ewf` is a Node binding and packaging layer around that upstream library, not a reimplementation of the Expert Witness Format itself.

Current project shape:

- ESM-only package output bundled with `rolldown`
- Native N-API addon built from vendored `libewf`
- `pnpm` workflow with `vitest`, `oxlint`, and `oxfmt`
- Public API exported with `pyewf`-style snake_case names

## Upstream Credit

Full credit for the underlying EWF parsing and writing implementation belongs to the upstream [`libewf`](https://github.com/libyal/libewf/) project.

- Upstream project: [`libyal/libewf`](https://github.com/libyal/libewf/)
- Upstream README in this repo: [references/libewf/README](/Users/joesadoski/Projects/node-ewf/references/libewf/README)
- Upstream C API reference used for this binding: [references/libewf/manuals/libewf.3](/Users/joesadoski/Projects/node-ewf/references/libewf/manuals/libewf.3)
- Upstream Python binding we are mirroring: [references/libewf/pyewf](/Users/joesadoski/Projects/node-ewf/references/libewf/pyewf)

The goal of this repository is to make that upstream capability available to Node.js consumers with a `pyewf`-compatible API on Node 24+.

Useful commands:

```sh
pnpm install
pnpm test
pnpm build
pnpm verify
pnpm pack:smoke
```
