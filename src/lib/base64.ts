/** Few enough to pass as arguments of one call. */
const PART = 0x8000;

export function fromBase64(base64: string) {
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < bytes.length; index++) bytes[index] = binary.charCodeAt(index);
	return bytes;
}

/** Joins large parts, because joining single characters takes much more time and memory. */
export function toBase64(bytes: Uint8Array) {
	let binary = '';
	for (let start = 0; start < bytes.length; start += PART)
		binary += String.fromCharCode(...bytes.subarray(start, start + PART));
	return btoa(binary);
}
