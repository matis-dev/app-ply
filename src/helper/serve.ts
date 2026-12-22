import type { Readable, Writable } from 'node:stream';
import { fail, type Result } from '../lib/errors';
import { PART_LENGTH, PROTOCOL, REQUEST_BYTES_MAX, requestSchema } from '../lib/messages';

type Run = (task: string, body: unknown, signal: AbortSignal) => Promise<Result<unknown>>;

/** Chrome puts the length of each message in front of it, as four bytes. */
const LENGTH_BYTES = 4;

function parse(message: Buffer): unknown {
	try {
		return JSON.parse(message.toString());
	} catch {
		return undefined;
	}
}

function send(output: Writable, message: unknown) {
	const text = Buffer.from(JSON.stringify(message));
	const length = Buffer.alloc(LENGTH_BYTES);
	length.writeUInt32LE(text.length);
	output.write(Buffer.concat([length, text]));
}

/** Base64 keeps letters such as ü whole when a reply is cut into parts. */
function reply(output: Writable, result: Result<unknown>) {
	const text = Buffer.from(JSON.stringify(result)).toString('base64');
	for (let start = 0; start < text.length; start += PART_LENGTH)
		send(output, {
			part: text.slice(start, start + PART_LENGTH),
			last: start + PART_LENGTH >= text.length
		});
}

async function answer(message: Buffer | undefined, run: Run, signal: AbortSignal) {
	const request = requestSchema.safeParse(message && parse(message));
	if (!request.success) return fail('invalid-request');
	const { version, task, body } = request.data;
	return version === PROTOCOL ? run(task, body, signal) : fail('helper-outdated');
}

/**
 * Handles one request and returns. Chrome closes `input` when the page cancels or goes away, and
 * ends this process about two seconds later, so a closed input stops the task at once.
 */
export async function serve(input: Readable, output: Writable, run: Run) {
	const gone = new AbortController();
	const message = await new Promise<Buffer | undefined>((resolve) => {
		let received = Buffer.alloc(0);
		input.on('data', (chunk: Buffer) => {
			received = Buffer.concat([received, chunk]);
			if (received.length < LENGTH_BYTES) return;
			const length = received.readUInt32LE();
			if (length > REQUEST_BYTES_MAX) resolve(undefined);
			else if (received.length >= LENGTH_BYTES + length)
				resolve(received.subarray(LENGTH_BYTES, LENGTH_BYTES + length));
		});
		input.on('close', () => {
			gone.abort();
			resolve(undefined);
		});
	});
	const result = await answer(message, run, gone.signal);
	if (!gone.signal.aborted) reply(output, result);
	input.destroy();
}
