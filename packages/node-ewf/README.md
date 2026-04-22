# node-ewf

`node-ewf` is the published JavaScript package for the `node-ewf` workspace.

It ships a stable ESM API plus one platform-specific native addon selected through `optionalDependencies`.

Supported prebuilt targets for this release:

- macOS `arm64`
- macOS `x64`
- Linux `arm64`
- Linux `x64`

Install:

```sh
npm install node-ewf
```

The matching `@node-ewf/<platform>-<arch>` package is installed automatically by npm when it is available for the current platform.
