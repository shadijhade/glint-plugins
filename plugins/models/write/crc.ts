// The checksum that a ZIP has for each file in it.

const TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
    let rest = byte;
    for (let bit = 0; bit < 8; bit += 1) rest = rest & 1 ? (rest >>> 1) ^ 0xedb88320 : rest >>> 1;
    return rest;
});

/** The checksum of `bytes`, or of all bytes so far when `before` is that of those in front of them. */
export function crcOf(bytes: Uint8Array, before = 0): number {
    let crc = ~before;
    for (let at = 0; at < bytes.length; at += 1) crc = TABLE[(crc ^ bytes[at]) & 255] ^ (crc >>> 8);
    return ~crc >>> 0;
}
