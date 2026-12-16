// Converts a byte-per-character string - the representation produced by
// latin1 decoding raw captured bytes (see background-capture.js's
// decodeRawBody) - back into the literal bytes it stands for. Passing such a
// string straight to fetch as a body has the Fetch API re-encode it as UTF-8,
// corrupting every byte 0x80 and above instead of sending it as captured.
export function byteStringToBytes(text) {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
        bytes[i] = text.charCodeAt(i) & 0xff;
    }
    return bytes;
}
