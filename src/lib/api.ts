import { z } from 'zod';
import { fail, isErrorCode, type Result } from './errors';
import { HELPER, partSchema, PROTOCOL, REPLY_LENGTH_MAX } from './messages';
import type { TaskName } from './server/tasks';

const bytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));

/** Chrome starts the helper for this one task. Disconnecting is how the helper learns to stop. */
function ask(task: TaskName, body: unknown, signal?: AbortSignal) {
	return new Promise<Result<unknown>>((resolve) => {
		if (signal?.aborted) {
			resolve(fail('cancelled'));
			return;
		}
		const port = chrome.runtime.connectNative(HELPER);
		let text = '';
		const finish = (result: Result<unknown>) => {
			resolve(result);
			port.disconnect();
		};
		signal?.addEventListener('abort', () => finish(fail('cancelled')), { once: true });
		port.onMessage.addListener((message: unknown) => {
			const received = partSchema.safeParse(message).data;
			text += received?.part ?? '';
			if (!received || text.length > REPLY_LENGTH_MAX) finish(fail('invalid-output'));
			else if (received.last) finish(read(text));
		});
		// Called when the helper is missing, cannot start, or stops, but not after our own disconnect.
		port.onDisconnect.addListener(() => {
			void chrome.runtime.lastError; // Reading it tells Chrome that the error is handled.
			resolve(fail(text ? 'failed' : 'helper-missing'));
		});
		port.postMessage({ version: PROTOCOL, task, body });
	});
}

function read(base64: string): Result<unknown> {
	try {
		const reply = JSON.parse(new TextDecoder().decode(bytes(base64))) as {
			ok?: unknown;
			data?: unknown;
			code?: unknown;
		};
		if (reply.ok === true) return { ok: true, data: reply.data };
		return fail(isErrorCode(reply.code) ? reply.code : 'failed');
	} catch {
		return fail('invalid-output');
	}
}

/** Gives the helper a task. Never throws: every failure comes back as a code. */
export async function post<T>(
	task: TaskName,
	body: unknown,
	schema: z.ZodType<T>,
	signal?: AbortSignal
): Promise<Result<T>> {
	const reply = await ask(task, body, signal);
	if (!reply.ok) return reply;
	const data = schema.safeParse(reply.data);
	return data.success ? { ok: true, data: data.data } : fail('invalid-output');
}

/** The same for the task that answers with a PDF. */
export async function postForPdf(body: unknown): Promise<Result<Blob>> {
	const reply = await post('pdf', body, z.base64());
	return reply.ok
		? { ok: true, data: new Blob([bytes(reply.data)], { type: 'application/pdf' }) }
		: reply;
}
