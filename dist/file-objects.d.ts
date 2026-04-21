export type EwfFileObject = {
    close?: () => void;
    getSize: () => bigint;
    read: (buffer: Buffer, offset: number, length: number, position: bigint) => number;
};
export type MaterializedFileObjects = {
    cleanup: () => void;
    filenames: string[];
};
export declare function assertValidFileObject(fileObject: unknown, index: number): asserts fileObject is EwfFileObject;
export declare function materializeFileObjects(fileObjects: readonly EwfFileObject[]): MaterializedFileObjects;
//# sourceMappingURL=file-objects.d.ts.map