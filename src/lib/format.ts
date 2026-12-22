import { getLocale } from '#lib/paraglide/runtime.js';

export const formatDate = (iso: string) =>
	new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(
		new Date(iso)
	);
