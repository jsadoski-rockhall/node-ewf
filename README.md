# node-ewf

`node-ewf` is a private workspace that builds and publishes the `node-ewf` package plus platform-specific native addon packages for macOS and Linux.

Published packages:

- `node-ewf`
- `@node-ewf/darwin-arm64`
- `@node-ewf/darwin-x64`
- `@node-ewf/linux-arm64`
- `@node-ewf/linux-x64`

This project is built on top of the upstream [`libewf`](https://github.com/libyal/libewf/) work by Joachim Metz and the libyal project. `node-ewf` is a Node binding and packaging layer around that upstream library, not a reimplementation of the Expert Witness Format itself.

Current workspace shape:

- ESM main package published from [packages/node-ewf](/Users/joesadoski/Projects/node-ewf/packages/node-ewf)
- Platform-specific prebuilt addon packages published from [packages/@node-ewf](/Users/joesadoski/Projects/node-ewf/packages/@node-ewf)
- Native N-API addon statically linked against vendored `libewf`
- `pnpm` workflow with `vitest`, `oxlint`, `oxfmt`, package smoke checks, and Electron smoke coverage

## Upstream Credit

Full credit for the underlying EWF parsing and writing implementation belongs to the upstream [`libewf`](https://github.com/libyal/libewf/) project.

- Upstream project: [`libyal/libewf`](https://github.com/libyal/libewf/)
- Upstream README in this repo: [references/libewf/README](/Users/joesadoski/Projects/node-ewf/references/libewf/README)
- Upstream C API reference used for this binding: [references/libewf/manuals/libewf.3](/Users/joesadoski/Projects/node-ewf/references/libewf/manuals/libewf.3)
- Upstream Python binding we are mirroring: [references/libewf/pyewf](/Users/joesadoski/Projects/node-ewf/references/libewf/pyewf)

Useful commands:

```sh
pnpm install
pnpm test
pnpm build
pnpm verify
pnpm pack:smoke
pnpm electron:smoke
```
