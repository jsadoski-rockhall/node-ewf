export type NativeAddon = {
    checkFileSignature: (filename: string) => boolean;
    getVersion: () => string;
    glob: (filename: string) => string[];
    NativeFileEntry: new (...args: never[]) => object;
    NativeHandle: new () => object;
};
export declare const addon: NativeAddon;
//# sourceMappingURL=addon.d.ts.map