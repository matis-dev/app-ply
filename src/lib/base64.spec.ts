import { describe, expect, it } from 'vitest';
import { fromBase64, toBase64 } from './base64';

describe('base64', () => {
	it('writes and reads known text', () => {
		expect(toBase64(new Uint8Array([72, 105, 33]))).toBe('SGkh');
		expect([...fromBase64('SGkh')]).toEqual([72, 105, 33]);
	});
	it('keeps every byte value, and copes with none', () => {
		const all = Uint8Array.from({ length: 256 }, (_, index) => index);
		expect(fromBase64(toBase64(all))).toEqual(all);
		expect(fromBase64(toBase64(new Uint8Array()))).toEqual(new Uint8Array());
	});
	it('keeps a file that is converted in several parts', () => {
		const long = Uint8Array.from({ length: 100_001 }, (_, index) => index % 251);
		expect(toBase64(long)).toBe(Buffer.from(long).toString('base64'));
		expect(fromBase64(toBase64(long))).toEqual(long);
	});
});
