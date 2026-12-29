import { getLocale } from '#lib/paraglide/runtime.js';

export const formatDate = (iso: string) =>
	new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(
		new Date(iso)
	);

/** The site a link leads to, as its label. */
export const siteOf = (url: string) => new URL(url).hostname.replace(/^www\./, '');

/** Letters that do not split into a base letter and an accent. */
export const plainLetters: Record<string, string> = {
	ä: 'ae',
	ö: 'oe',
	ü: 'ue',
	ß: 'ss',
	ł: 'l',
	ø: 'o'
};

/** A calendar day without a time. Noon keeps it on the same day in every time zone. */
export const formatDay = (day: string) => formatDate(`${day}T12:00:00`);

/** Today in the owner's time zone, as the date field writes it. */
export const today = () => new Date().toLocaleDateString('sv-SE');

/** Builds a safe file name: letters, digits, and dashes only, so no part can hold a path. */
export const fileName = (parts: string[], extension: string) =>
	parts
		.map((part) =>
			part
				.normalize('NFC')
				.replace(/[äöüßłø]/gi, (letter) => {
					const plain = plainLetters[letter.toLowerCase()];
					return letter === letter.toLowerCase() ? plain : plain[0].toUpperCase() + plain.slice(1);
				})
				.normalize('NFD')
				.replace(/\p{M}/gu, '')
				.replace(/[^a-z0-9]+/gi, '-')
				.replace(/^-|-$/g, '')
				.slice(0, 50)
		)
		.filter(Boolean)
		.join('_') + `.${extension}`;
