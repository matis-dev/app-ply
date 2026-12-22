import type { z } from 'zod';
import { fail, isErrorCode, type Result } from './errors';

/** Calls a local endpoint. Never throws: every failure comes back as a code. */
export async function post<T>(
	path: string,
	body: unknown,
	schema: z.ZodType<T>,
	signal?: AbortSignal
): Promise<Result<T>> {
	try {
		const response = await fetch(path, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
			signal
		});
		const reply = (await response.json()) as { ok?: unknown; data?: unknown; code?: unknown };
		if (reply.ok !== true) return fail(isErrorCode(reply.code) ? reply.code : 'failed');
		const data = schema.safeParse(reply.data);
		return data.success ? { ok: true, data: data.data } : fail('invalid-output');
	} catch {
		return fail(signal?.aborted ? 'cancelled' : 'server-unreachable');
	}
}
