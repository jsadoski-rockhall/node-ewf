export declare class ValueError extends Error {
    constructor(message: string, options?: ErrorOptions);
}
export declare class IOError extends Error {
    constructor(message: string, options?: ErrorOptions);
}
export declare class MemoryError extends Error {
    constructor(message: string, options?: ErrorOptions);
}
export declare function coerceError(error: unknown): never;
//# sourceMappingURL=errors.d.ts.map