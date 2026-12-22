import type { RequestHandler } from './$types';
import { builtProfileSchema, profileRequest } from '#lib/schemas.ts';
import { generate } from '#lib/server/cli/claude.ts';
import { profilePrompt, profileSystem } from '#lib/server/prompts.ts';
import { respond } from '#lib/server/respond.ts';

export const POST: RequestHandler = ({ request }) =>
	respond(request, profileRequest, ({ settings, sourceText }, signal) =>
		generate({
			settings,
			system: profileSystem,
			prompt: profilePrompt(sourceText),
			schema: builtProfileSchema,
			signal
		})
	);
