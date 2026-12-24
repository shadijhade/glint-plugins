// The kinds of numbers that files have as bytes.

/** A kind of number: how many bytes it has, and how it is read. */
export interface Kind {
    readonly size: number;
    /** The largest one, which stands for 1 where the numbers are parts of a color or of a whole. */
    readonly full: number;
    read(view: DataView, at: number, isLittle: boolean): number;
}

export const CHAR: Kind = { size: 1, full: 127, read: (view, at) => view.getInt8(at) };
export const UCHAR: Kind = { size: 1, full: 255, read: (view, at) => view.getUint8(at) };
export const SHORT: Kind = { size: 2, full: 32767, read: (view, at, isLittle) => view.getInt16(at, isLittle) };
export const USHORT: Kind = { size: 2, full: 65535, read: (view, at, isLittle) => view.getUint16(at, isLittle) };
export const INT: Kind = { size: 4, full: 255, read: (view, at, isLittle) => view.getInt32(at, isLittle) };
export const UINT: Kind = { size: 4, full: 255, read: (view, at, isLittle) => view.getUint32(at, isLittle) };
export const FLOAT: Kind = { size: 4, full: 1, read: (view, at, isLittle) => view.getFloat32(at, isLittle) };
export const DOUBLE: Kind = { size: 8, full: 1, read: (view, at, isLittle) => view.getFloat64(at, isLittle) };
