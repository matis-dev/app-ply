import type { RequestHandler } from './$types';
import { fetchRequest } from '#lib/schemas.ts';
import { fetchPosting } from '#lib/server/fetch-posting.ts';
import { respond } from '#lib/server/respond.ts';

export const POST: RequestHandler = ({ request }) =>
	respond(request, fetchRequest, ({ url }, signal) => fetchPosting(url, { signal }));
