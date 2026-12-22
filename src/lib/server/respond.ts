import { json } from '@sveltejs/kit';
import type { z } from 'zod';
import { fail, type Result } from '../errors';

/** Parses the body, runs the handler, and answers with data or an error code. */
export async function respond<Body, Data>(
	request: Request,
	schema: z.ZodType<Body>,
	handler: (body: Body, signal: AbortSignal) => Promise<Result<Data>>
): Promise<Response> {
	const body = schema.safeParse(await request.json().catch(() => undefined));
	if (!body.success) return json(fail('invalid-request'), { status: 400 });
	try {
		const result = await handler(body.data, request.signal);
		if (!result.ok) console.warn(`[apply] ${new URL(request.url).pathname}: ${result.code}`);
		return json(result, { status: result.ok ? 200 : 502 });
	} catch {
		// The error may quote the posting or the profile, so only the fact is logged.
		console.error(`[apply] ${new URL(request.url).pathname}: unexpected error`);
		return json(fail('failed'), { status: 500 });
	}
}
