# node-ewf

`node-ewf` is a Node 24+ ESM package that mirrors the low-level `pyewf` surface on top of vendored `libewf`.

Current project shape:

- ESM-only package output bundled with `rolldown`
- Native N-API addon built from vendored `libewf`
- `pnpm` workflow with `vitest`, `oxlint`, and `oxfmt`
- Public API exported with `pyewf`-style snake_case names

Useful commands:

```sh
pnpm install
pnpm test
pnpm build
pnpm verify
pnpm pack:smoke
```
