export declare const binaryPackages: {
    readonly "darwin-arm64": "@node-ewf/darwin-arm64";
    readonly "darwin-x64": "@node-ewf/darwin-x64";
    readonly "linux-arm64": "@node-ewf/linux-arm64";
    readonly "linux-x64": "@node-ewf/linux-x64";
};
export type NativeAddon = {
    checkFileSignature: (filename: string) => boolean;
    getVersion: () => string;
    glob: (filename: string) => string[];
    NativeFileEntry: new (...args: never[]) => object;
    NativeHandle: new () => object;
};
export declare function resolveBinaryPackage(platform?: NodeJS.Platform, arch?: NodeJS.Architecture): "@node-ewf/darwin-arm64" | "@node-ewf/darwin-x64" | "@node-ewf/linux-arm64" | "@node-ewf/linux-x64";
export declare function loadAddon(loader?: (id: string) => unknown, platform?: NodeJS.Platform, arch?: NodeJS.Architecture): NativeAddon;
export declare const addon: NativeAddon;
//# sourceMappingURL=addon.d.ts.map