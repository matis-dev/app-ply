import type { RequestHandler } from './$types';
import { analyseRequest, analysisSchema } from '#lib/schemas.ts';
import { generate } from '#lib/server/cli/claude.ts';
import { analysisPrompt, analysisSystem } from '#lib/server/prompts.ts';
import { respond } from '#lib/server/respond.ts';

export const POST: RequestHandler = ({ request }) =>
	respond(request, analyseRequest, ({ settings, profile, posting }, signal) =>
		generate({
			settings,
			system: analysisSystem,
			prompt: analysisPrompt(profile, posting),
			schema: analysisSchema,
			signal
		})
	);
