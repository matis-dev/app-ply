import type { Job } from '../../schemas';

const PLACES_MAX = 3;

const HERE_CODES = new Set([
	'germany',
	'deutschland',
	'de',
	'deu',
	'european union',
	'eu',
	'europe'
]);

/** Never includes "DE", which is Delaware in US locations such as "Wilmington, DE, United States". */
const HERE_NAMES = new Set([
	'germany',
	'deutschland',
	'european union',
	'europäische union',
	'eu',
	'europe',
	'europa',
	'emea',
	'dach'
]);

const SKIP_REGIONS = new Set(['DE', 'EU', 'EZ', 'UN', 'XA', 'XB', 'ZZ', 'QO']);

const OTHER_COUNTRIES = (() => {
	const names = new Set(['england', 'scotland', 'wales', 'turkey', 'czech republic', 'uae']);
	const lists = ['en', 'de'].flatMap((locale) =>
		(['long', 'short'] as const).map(
			(style) => new Intl.DisplayNames([locale], { type: 'region', style, fallback: 'none' })
		)
	);
	for (let first = 65; first <= 90; first++) {
		for (let second = 65; second <= 90; second++) {
			const code = String.fromCharCode(first, second);
			if (SKIP_REGIONS.has(code)) continue;
			for (const list of lists) {
				const name = list.of(code)?.toLowerCase();
				if (name) names.add(name);
			}
		}
	}
	return names;
})();

export type Place = { name: string; here: boolean };

/** True when a structured country field names Germany, the EU, Europe, or is empty. */
export const isHere = (country?: string | null) => {
	const value = country?.trim().toLowerCase() ?? '';
	return !value || HERE_CODES.has(value);
};

/**
 * Looks for a country or region name in free text. True for Germany/EU/Europe/EMEA/DACH, false for
 * another country, undefined when no country is named.
 */
export function hereIn(text: string): boolean | undefined {
	const parts = text
		.toLowerCase()
		.split(/[,;/()[\]]|\s+[-–—]\s+|\s+or\s+/i)
		.map((part) => part.trim())
		.filter(Boolean);
	if (parts.some((part) => HERE_NAMES.has(part))) return true;
	if (parts.some((part) => OTHER_COUNTRIES.has(part))) return false;
	return undefined;
}

/** Shows places that count as here first, up to three, with an ellipsis if more exist. */
export function placeText(places: Place[]) {
	const ordered = [...places.filter(({ here }) => here), ...places.filter(({ here }) => !here)]
		.map(({ name }) => name)
		.filter(Boolean);
	const unique = [...new Set(ordered)];
	return [...unique.slice(0, PLACES_MAX), ...(unique.length > PLACES_MAX ? ['…'] : [])]
		.join('; ')
		.slice(0, 300);
}

/** "remote" in all places means full, in some means partial, in none means unknown. */
export function remoteIn(places: Place[]): Job['remote'] {
	const names = places.map(({ name }) => name).filter(Boolean);
	const remote = names.filter((name) => /\bremote\b/i.test(name)).length;
	if (!remote) return 'unknown';
	return remote === names.length ? 'full' : 'partial';
}
