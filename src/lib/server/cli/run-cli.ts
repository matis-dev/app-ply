import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fail, type Result } from '../../errors';

export type CliOutput = { stdout: string; exitCode: number | null };
export type CliOptions = {
	input?: string;
	signal: AbortSignal;
	timeoutMs: number;
	maxBytes?: number;
};

/** An API key in the environment would outrank the subscription login and bill per use. */
function childEnv() {
	const env = { ...process.env };
	delete env.ANTHROPIC_API_KEY;
	delete env.ANTHROPIC_AUTH_TOKEN;
	delete env.CLAUDECODE;
	return env;
}

/**
 * Runs a CLI in an empty temporary folder. No shell is involved, and untrusted text belongs in
 * `input` (stdin), never in `args`.
 */
export async function runCli(
	bin: string,
	args: string[],
	{ input = '', signal, timeoutMs, maxBytes = 5_000_000 }: CliOptions
): Promise<Result<CliOutput>> {
	const cwd = await mkdtemp(join(tmpdir(), 'apply-cli-'));
	try {
		return await new Promise((resolve) => {
			const timeout = AbortSignal.timeout(timeoutMs);
			const child = spawn(bin, args, {
				cwd,
				env: childEnv(),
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
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
}
