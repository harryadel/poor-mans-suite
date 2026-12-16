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

// The inverse of byteStringToBytes: turn raw bytes (for example a file the
// user re-attached through a file picker) into the binary-safe latin1 string
// representation the multipart body helpers store in memory.
export function bytesToByteString(bytes) {
    let result = '';
    const BATCH = 0x8000;
    for (let i = 0; i < bytes.length; i += BATCH) {
        result += String.fromCharCode.apply(null, bytes.subarray(i, i + BATCH));
    }
    return result;
}

// Decodes base64 (as used by the page upload hook when sending over
// window.postMessage/runtime messaging) into the same binary-safe latin1
// byte-string representation used by the multipart attachment helpers.
export function base64ToByteString(base64) {
    if (typeof base64 !== 'string') return '';
    return atob(base64);
}
