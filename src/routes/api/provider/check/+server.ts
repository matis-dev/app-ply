import type { RequestHandler } from './$types';
import { checkRequest } from '#lib/schemas.ts';
import { checkLogin } from '#lib/server/cli/claude.ts';
import { respond } from '#lib/server/respond.ts';

export const POST: RequestHandler = ({ request }) =>
	respond(request, checkRequest, (_body, signal) => checkLogin(signal));
