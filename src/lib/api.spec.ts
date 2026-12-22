import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { post, postForPdf } from './api';
import { HELPER, PROTOCOL } from './messages';

/** Plays Chrome's side of the connection. Each test decides what the helper says. */
let say: (message: unknown) => void;
let stop: () => void;
const port = {
	onMessage: { addListener: (listener: typeof say) => (say = listener) },
	onDisconnect: { addListener: (listener: typeof stop) => (stop = listener) },
	postMessage: vi.fn(),
	disconnect: vi.fn()
};
const connectNative = vi.fn(() => port);
const encode = (reply: unknown) => Buffer.from(JSON.stringify(reply)).toString('base64');
const answer = (reply: unknown) => say({ part: encode(reply), last: true });
const check = (signal?: AbortSignal) => post('check', { provider: 'claude' }, z.string(), signal);

beforeEach(() => vi.stubGlobal('chrome', { runtime: { connectNative, lastError: undefined } }));
afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

describe('post', () => {
	it('gives the helper the task and returns its data', async () => {
		const result = check();
		answer({ ok: true, data: 'text' });
		expect(await result).toEqual({ ok: true, data: 'text' });
		expect(connectNative).toHaveBeenCalledWith(HELPER);
		expect(port.postMessage).toHaveBeenCalledWith({
			version: PROTOCOL,
			task: 'check',
			body: { provider: 'claude' }
		});
		expect(port.disconnect).toHaveBeenCalled();
	});
	it('puts a reply together that is cut in the middle of a letter', async () => {
		const result = check();
		const text = encode({ ok: true, data: 'Müller, Łódź' });
		for (const at of [...text].keys()) say({ part: text[at], last: at === text.length - 1 });
		expect(await result).toEqual({ ok: true, data: 'Müller, Łódź' });
	});
	it('refuses data of the wrong shape', async () => {
		const result = check();
		answer({ ok: true, data: 5 });
		expect(await result).toEqual({ ok: false, code: 'invalid-output' });
	});
	it.each([
		['an unknown message', { text: 'hello' }],
		['a part that is no JSON', { part: 'AAAA', last: true }],
		['a reply that never ends', { part: 'A'.repeat(40_000_001), last: false }]
	])('refuses %s and disconnects', async (_name, message) => {
		const result = check();
		say(message);
		expect(await result).toEqual({ ok: false, code: 'invalid-output' });
		expect(port.disconnect).toHaveBeenCalled();
	});
	it('passes a known error code on and replaces an unknown one', async () => {
		const known = check();
		answer({ ok: false, code: 'timeout' });
		expect(await known).toEqual({ ok: false, code: 'timeout' });
		const unknown = check();
		answer({ ok: false, code: 'toString' });
		expect(await unknown).toEqual({ ok: false, code: 'failed' });
	});
	it('tells a helper that never answers apart from one that breaks off', async () => {
		const missing = check();
		stop();
		expect(await missing).toEqual({ ok: false, code: 'helper-missing' });
		const broken = check();
		say({ part: 'e30', last: false });
		stop();
		expect(await broken).toEqual({ ok: false, code: 'failed' });
	});
	it('disconnects when it is cancelled, which stops the helper', async () => {
		const run = new AbortController();
		const result = check(run.signal);
		run.abort();
		expect(await result).toEqual({ ok: false, code: 'cancelled' });
		expect(port.disconnect).toHaveBeenCalled();
	});
	it('does not start the helper for a request that is already cancelled', async () => {
		expect(await check(AbortSignal.abort())).toEqual({ ok: false, code: 'cancelled' });
		expect(connectNative).not.toHaveBeenCalled();
	});
});

describe('postForPdf', () => {
	it('returns the file', async () => {
		const result = postForPdf({});
		answer({ ok: true, data: Buffer.from('%PDF-').toString('base64') });
		const file = await result;
		expect(file.ok && file.data.type).toBe('application/pdf');
		expect(file.ok && (await file.data.text())).toBe('%PDF-');
	});
	it('passes on why there is no file', async () => {
		const result = postForPdf({});
		answer({ ok: false, code: 'chrome-missing' });
		expect(await result).toEqual({ ok: false, code: 'chrome-missing' });
	});
});
