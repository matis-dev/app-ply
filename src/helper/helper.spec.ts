import { spawnSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settings } from '../../tests/samples.ts';
import { EXTENSION_ID } from '../extension/manifest.ts';
import type { Result } from '../lib/errors';
import { HELPER, PROTOCOL, REQUEST_BYTES_MAX } from '../lib/messages';
import { runTask } from '../lib/server/tasks';
import { chromes, install, remove } from './install.ts';
import { serve } from './serve';

let folder: string;
beforeEach(() => (folder = mkdtempSync(join(tmpdir(), 'app-ply-spec-'))));
afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(folder, { recursive: true });
});

const frame = (text: string) => {
	const length = Buffer.alloc(4);
	length.writeUInt32LE(Buffer.byteLength(text));
	return Buffer.concat([length, Buffer.from(text)]);
};
const request = (body: unknown = {}, change = {}) =>
	frame(JSON.stringify({ version: PROTOCOL, task: 'check', body, ...change }));

/** Reads the messages the way Chrome does, and refuses the ones Chrome would refuse. */
function decode(bytes: Buffer) {
	let text = '';
	let parts = 0;
	for (let at = 0; at < bytes.length; parts++) {
		const length = bytes.readUInt32LE(at);
		expect(length).toBeLessThan(1024 * 1024);
		const message = bytes.subarray(at + 4, at + 4 + length).toString();
		text += (JSON.parse(message) as { part: string }).part;
		at += 4 + length;
	}
	return { parts, reply: text && (JSON.parse(Buffer.from(text, 'base64').toString()) as unknown) };
}
const done = (data: unknown) => vi.fn(() => Promise.resolve({ ok: true, data } as Result<unknown>));

async function talk(chunks: Buffer[], run = done('fine')) {
	const [input, output] = [new PassThrough(), new PassThrough()];
	const finished = serve(input, output, run);
	for (const chunk of chunks) input.write(chunk);
	await finished;
	output.end();
	return decode(await buffer(output));
}

describe('serve', () => {
	it('answers one request, also when it arrives in pieces', async () => {
		const run = done('fine');
		const bytes = request({ a: 'ü' });
		const pieces = [bytes.subarray(0, 2), bytes.subarray(2, 9), bytes.subarray(9)];
		expect(await talk(pieces, run)).toEqual({ parts: 1, reply: { ok: true, data: 'fine' } });
		expect(run).toHaveBeenCalledExactlyOnceWith('check', { a: 'ü' }, expect.any(AbortSignal));
	});
	it('sends a reply above the limit of Chrome in parts, with every letter whole', async () => {
		const long = 'ü€'.repeat(500_000);
		const { parts, reply } = await talk([request()], done(long));
		expect(parts).toBeGreaterThan(2);
		expect(reply).toEqual({ ok: true, data: long });
	});
	it.each([1, PROTOCOL + 1])('names a page or a helper of version %i', async (version) => {
		const run = done('fine');
		const { reply } = await talk([request({}, { version })], run);
		expect(reply).toEqual({ ok: false, code: 'helper-outdated' });
		expect(run).not.toHaveBeenCalled();
	});
	const huge = Buffer.alloc(4);
	huge.writeUInt32LE(REQUEST_BYTES_MAX + 1);
	it.each([
		['text that is no JSON', frame('{')],
		['an unknown field', request({}, { extra: 1 })],
		['a length above the limit', huge]
	])('refuses %s', async (_name, bytes) => {
		const run = done('fine');
		expect((await talk([bytes], run)).reply).toEqual({ ok: false, code: 'invalid-request' });
		expect(run).not.toHaveBeenCalled();
	});
	it('stops quietly when Chrome goes away before asking', async () => {
		const [input, output] = [new PassThrough(), new PassThrough()];
		const run = done('fine');
		const finished = serve(input, output, run);
		input.end();
		await finished;
		expect(output.read()).toBeNull();
		expect(run).not.toHaveBeenCalled();
	});
	it('ends the AI tool and deletes its folder when Chrome goes away during a run', async () => {
		const id = crypto.randomUUID();
		const note = join(folder, `fake-cli-${id}`);
		vi.stubEnv('TMPDIR', folder);
		vi.stubEnv('PATH', `${resolve('e2e/bin')}:${process.env.PATH}`);
		const [input, output] = [new PassThrough(), new PassThrough()];
		const finished = serve(input, output, runTask);
		const posting = `[[fake:hang]] [[pid:${id}]]`;
		input.write(request({ settings, profile: 'React', posting }, { task: 'analyse' }));
		await vi.waitFor(() => expect(readFileSync(note, 'utf8')).not.toBe(''), 5000);
		const pid = Number(readFileSync(note, 'utf8'));
		expect(process.kill(pid, 0)).toBe(true);

		input.end();
		await finished;
		await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow('ESRCH'));
		expect(readdirSync(folder)).toEqual([`fake-cli-${id}`]);
		expect(output.read()).toBeNull();
	});
});

describe('install', () => {
	const places = () => ({
		hosts: join(folder, 'chrome/hosts'),
		helper: join(folder, "it's/helper")
	});
	const file = () => join(places().hosts, `${HELPER}.json`);
	const build = () => {
		mkdirSync(places().helper, { recursive: true });
		writeFileSync(join(places().helper, 'main.js'), 'console.log(process.env.PATH)');
	};

	it('allows exactly one extension and starts the helper with the search path', () => {
		build();
		const path = '/usr/bin:relative::/x/node_modules/.bin:/opt/a b';
		expect(install(places(), process.execPath, path)).toBe('installed');
		const host = JSON.parse(readFileSync(file(), 'utf8')) as Record<string, unknown>;
		expect(HELPER).toMatch(/^[a-z0-9_]+(\.[a-z0-9_]+)*$/);
		expect(host).toMatchObject({
			name: HELPER,
			type: 'stdio',
			allowed_origins: [`chrome-extension://${EXTENSION_ID}/`]
		});
		const start = String(host.path);
		expect(start).toMatch(/app-ply-helper$/);
		expect(statSync(start).mode & 0o777).toBe(0o755 & ~process.umask());
		expect(spawnSync(start, { env: {} }).stdout.toString()).toBe('/usr/bin:/opt/a b\n');
	});
	it('can be repeated, and removed again', () => {
		build();
		install(places(), process.execPath, '/usr/bin');
		expect(install(places(), process.execPath, '/usr/bin')).toBe('installed');
		expect(remove(places())).toBe('removed');
		expect(existsSync(file())).toBe(false);
		expect(existsSync(join(places().helper, 'app-ply-helper'))).toBe(false);
		expect(remove(places())).toBe('removed');
	});
	it('says when the helper is not built yet', () => {
		expect(install(places(), process.execPath, '/usr/bin')).toBe('not-built');
		expect(existsSync(file())).toBe(false);
	});
	it.each(['{"allowed_origins":["chrome-extension://other/"]}', '{}', 'text'])(
		'leaves a file alone that it did not write: %s',
		(text) => {
			build();
			mkdirSync(places().hosts, { recursive: true });
			writeFileSync(file(), text);
			expect(install(places(), process.execPath, '/usr/bin')).toBe('not-ours');
			expect(remove(places())).toBe('not-ours');
			expect(readFileSync(file(), 'utf8')).toBe(text);
		}
	);
	describe('for a Chrome from Flatpak', () => {
		const flatpakHosts = () =>
			join(folder, '.var/app/com.google.Chrome/config/google-chrome/NativeMessagingHosts');
		const sandboxed = () => ({ ...places(), hosts: flatpakHosts(), flatpak: true });

		it('finds it next to the usual one, only when it is there', () => {
			const usual = { hosts: join(folder, '.config/google-chrome/NativeMessagingHosts') };
			expect(chromes(folder)).toEqual([usual]);
			mkdirSync(join(folder, '.var/app/com.google.Chrome'), { recursive: true });
			expect(chromes(folder)).toEqual([usual, { hosts: flatpakHosts(), flatpak: true }]);
		});
		it('starts the helper outside the sandbox, from a file that Chrome can see', () => {
			build();
			expect(install(sandboxed(), process.execPath, '/usr/bin')).toBe('installed');
			const host = JSON.parse(readFileSync(join(flatpakHosts(), `${HELPER}.json`), 'utf8')) as {
				path: string;
			};
			expect(host.path).toBe(join(flatpakHosts(), 'app-ply-helper'));

			// Stands in for Flatpak's own tool: shows what it is asked to run, then runs it.
			const bin = join(folder, 'bin');
			mkdirSync(bin);
			writeFileSync(join(bin, 'flatpak-spawn'), '#!/bin/sh\necho "$1"\nshift\nexec "$@"\n', {
				mode: 0o755
			});
			const run = spawnSync(host.path, { env: { PATH: `${bin}:/usr/bin:/bin` } });
			expect(run.stdout.toString()).toBe('--host\n/usr/bin\n');
		});
		it('removes both files again', () => {
			build();
			install(sandboxed(), process.execPath, '/usr/bin');
			expect(remove(sandboxed())).toBe('removed');
			expect(readdirSync(flatpakHosts())).toEqual([]);
			expect(existsSync(join(places().helper, 'app-ply-helper'))).toBe(false);
		});
		it('is part of the command', () => {
			mkdirSync(flatpakHosts(), { recursive: true });
			const origins = [`chrome-extension://${EXTENSION_ID}/`];
			writeFileSync(
				join(flatpakHosts(), `${HELPER}.json`),
				JSON.stringify({ allowed_origins: origins })
			);
			const run = spawnSync(process.execPath, ['src/helper/cli.ts', 'remove'], {
				env: { HOME: folder, APP_PLY_DIST: folder }
			});
			expect(run.stdout.toString()).toBe('The helper is removed.\n');
			expect(readdirSync(flatpakHosts())).toEqual([]);
		});
	});
	describe('the command, installing', () => {
		const run = () =>
			spawnSync(process.execPath, ['src/helper/cli.ts'], {
				env: { HOME: folder, APP_PLY_DIST: folder }
			});
		const inHome = (config: string) =>
			join(folder, config, 'google-chrome/NativeMessagingHosts', `${HELPER}.json`);
		const flatpak = () => inHome('.var/app/com.google.Chrome/config');
		const built = () => {
			mkdirSync(join(folder, 'helper'));
			writeFileSync(join(folder, 'helper/main.js'), '');
		};

		it('tells every Chrome, and names the permission that Flatpak needs', () => {
			built();
			mkdirSync(join(folder, '.var/app/com.google.Chrome'), { recursive: true });
			const { status, stdout } = run();
			expect(status).toBe(0);
			expect(existsSync(inHome('.config'))).toBe(true);
			expect(existsSync(flatpak())).toBe(true);
			expect(stdout.toString()).toContain('Chrome from Flatpak needs a permission');
		});
		it('says once that the helper is not built, and fails', () => {
			mkdirSync(join(folder, '.var/app/com.google.Chrome'), { recursive: true });
			const { status, stdout } = run();
			expect(status).toBe(1);
			expect(stdout.toString()).toBe(
				'There is no helper to install yet. Run "pnpm build" first.\n'
			);
		});
		it('fails when one Chrome has another program under the name, and still tells the other', () => {
			built();
			mkdirSync(dirname(flatpak()), { recursive: true });
			writeFileSync(flatpak(), '{}');
			const { status, stdout } = run();
			expect(status).toBe(1);
			expect(existsSync(inHome('.config'))).toBe(true);
			expect(readFileSync(flatpak(), 'utf8')).toBe('{}');
			expect(stdout.toString()).toContain('Nothing was changed there.');
			expect(stdout.toString()).not.toContain('needs a permission');
		});
	});
	it('the command changes only the folders it is given, never the installed helper', () => {
		const start = join(folder, 'helper/app-ply-helper');
		mkdirSync(join(folder, 'helper'));
		writeFileSync(start, '');
		const run = spawnSync(process.execPath, ['src/helper/cli.ts', 'remove'], {
			env: { HOME: folder, APP_PLY_DIST: folder }
		});
		expect(run.stdout.toString()).toBe('The helper is removed.\n');
		expect(run.status).toBe(0);
		expect(existsSync(start)).toBe(false);
	});
});
