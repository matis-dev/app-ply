import type { Handle } from '@sveltejs/kit/hooks';
import { getTextDirection } from '#lib/paraglide/runtime.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { refuseRequest } from '#lib/server/guard.ts';

export const handle: Handle = ({ event, resolve }) => {
	if (event.url.pathname.startsWith('/api')) {
		const status = refuseRequest(event.request);
		return status ? new Response(null, { status }) : resolve(event);
	}
	return paraglideMiddleware(event.request, ({ request, locale }) =>
		resolve(
			{ ...event, request },
			{
				transformPageChunk: ({ html }) =>
					html
						.replace('%paraglide.lang%', locale)
						.replace('%paraglide.dir%', getTextDirection(locale))
			}
		)
	);
};
