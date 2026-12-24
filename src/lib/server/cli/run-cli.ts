import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fail, type Result } from '../../errors';

export type CliOutput = { stdout: string; exitCode: number | null; file?: Buffer };
export type CliOptions = {
	input?: string;
	signal: AbortSignal;
	timeoutMs: number;
	maxBytes?: number;
	/** Written into the temporary folder before the run. Names are ours, never from input. */
	files?: Record<string, string>;
	/**
	 * Makes the temporary folder the tool's home, for a tool that saves conversations there. It also
	 * gets nothing else from the environment that it does not need.
	 */
	ownHome?: boolean;
	/** Read back before the folder is deleted; left out when missing, empty, or over `maxBytes`. */
	outputFile?: string;
};

/** An API key in the environment would outrank the subscription login and bill per use. */
function childEnv() {
	const env = { ...process.env };
	delete env.ANTHROPIC_API_KEY;
	delete env.ANTHROPIC_AUTH_TOKEN;
	delete env.CLAUDECODE;
	return env;
}

/** What a tool needs to start and to find its login in the system's keyring. No API key passes. */
const KEPT = ['PATH', 'DBUS_SESSION_BUS_ADDRESS', 'XDG_RUNTIME_DIR'];
const ownHomeEnv = (home: string) => ({
	...Object.fromEntries(KEPT.map((name) => [name, process.env[name]])),
	HOME: home
});

export function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

const FOLDER = 'app-ply-cli-';
/** Longer than any run may take. */
const LEFTOVER_MS = 10 * 60_000;

/** A run that was ended from outside, for example by a shutdown, leaves personal data behind. */
async function removeLeftovers() {
	for (const name of await readdir(tmpdir())) {
		if (!name.startsWith(FOLDER)) continue;
		const path = join(tmpdir(), name);
		const { mtimeMs } = await stat(path).catch(() => ({ mtimeMs: Infinity }));
		if (Date.now() - mtimeMs > LEFTOVER_MS)
			await rm(path, { recursive: true, force: true }).catch(() => {});
	}
}

async function readOutput(path: string, maxBytes: number) {
	const { size } = await stat(path).catch(() => ({ size: 0 }));
	return size > 0 && size <= maxBytes ? readFile(path) : undefined;
}

/**
 * Runs a CLI in an empty temporary folder. No shell is involved, and untrusted text belongs in
 * `input` (stdin), never in `args`.
 */
export async function runCli(
	bin: string,
	args: string[],
	{
		input = '',
		signal,
		timeoutMs,
		maxBytes = 5_000_000,
		files = {},
		ownHome = false,
		outputFile
	}: CliOptions
): Promise<Result<CliOutput>> {
	await removeLeftovers();
	const cwd = await mkdtemp(join(tmpdir(), FOLDER));
	try {
		for (const [name, content] of Object.entries(files)) {
			const path = join(cwd, name);
			await mkdir(dirname(path), { recursive: true });
			await writeFile(path, content);
		}
		const run = await new Promise<Result<CliOutput>>((resolve) => {
			const timeout = AbortSignal.timeout(timeoutMs);
			const child = spawn(bin, args, {
				cwd,
				env: ownHome ? ownHomeEnv(cwd) : childEnv(),
				shell: false,
				stdio: ['pipe', 'pipe', 'ignore'],
				signal: AbortSignal.any([signal, timeout]),
				killSignal: 'SIGKILL'
			});
			const chunks: Buffer[] = [];
			let size = 0;
			child.stdout.on('data', (chunk: Buffer) => {
				size += chunk.length;
				if (size > maxBytes) child.kill('SIGKILL');
				else chunks.push(chunk);
			});
			child.on('error', (error: NodeJS.ErrnoException) => {
				if (signal.aborted) resolve(fail('cancelled'));
				else if (timeout.aborted) resolve(fail('timeout'));
				else resolve(fail(error.code === 'ENOENT' ? 'not-installed' : 'failed'));
			});
			child.on('close', (exitCode) => {
				if (size > maxBytes) resolve(fail('invalid-output'));
				else resolve({ ok: true, data: { stdout: Buffer.concat(chunks).toString(), exitCode } });
			});
			// A CLI that exits before reading its input closes the pipe; `close` reports that run.
			child.stdin.on('error', () => {});
			child.stdin.end(input);
		});
		if (!run.ok || !outputFile) return run;
		return {
			ok: true,
			data: { ...run.data, file: await readOutput(join(cwd, outputFile), maxBytes) }
		};
	} finally {
		// A killed browser's helpers can still be writing for a moment, hence the retries.
		await rm(cwd, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
	}
}
