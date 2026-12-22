const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * Decides whether an API request comes from our own page. Without this, any website open in the
 * browser could reach localhost and spend the owner's AI subscription.
 * Returns the status to refuse with, or undefined to let it through.
 */
export function refuseRequest(request: Request): 403 | 415 | undefined {
	const host = request.headers.get('host');
	if (!host || !LOCAL_HOSTS.has(host.replace(/:\d+$/, ''))) return 403;

	const origin = request.headers.get('origin');
	if (origin !== null && origin !== `http://${host}`) return 403;
	if (request.headers.get('sec-fetch-site') === 'cross-site') return 403;

	const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
	return type === 'application/json' ? undefined : 415;
}
