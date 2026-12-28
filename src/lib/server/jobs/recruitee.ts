import { z } from 'zod';
import type { Job } from '../../schemas';
import type { Posting } from './companies';
import { cleanMarkup, getJson, isHttps, readRows } from './get-json';
import { isHere, type Place } from './places';

const pageSchema = z.object({ offers: z.array(z.unknown()) });
const locationSchema = z.object({
	name: z.string().default(''),
	country: z.string().nullish(),
	country_code: z.string().nullish()
});
const rowSchema = z.object({
	id: z.union([z.number().int(), z.string().min(1)]),
	title: z.string().trim().min(1),
	careers_url: z.string(),
	locations: z.array(locationSchema).default([]),
	remote: z.boolean().nullish(),
	hybrid: z.boolean().nullish(),
	on_site: z.boolean().nullish(),
	employment_type_code: z.string().nullish(),
	published_at: z.string().nullish(),
	description: z.string().nullish(),
	requirements: z.string().nullish()
});
type Row = z.infer<typeof rowSchema>;

function formatPlace(name: string, country: string) {
	if (!name) return country;
	if (!country || name.toLowerCase().includes(country.toLowerCase())) return name;
	return `${name}, ${country}`;
}

function placesOf(row: Row): Place[] {
	if (!row.locations.length) return [{ name: '', here: true }];
	return row.locations.map(({ name, country, country_code }) => ({
		name: formatPlace(name.trim(), (country ?? '').trim()),
		here: isHere(country_code || country)
	}));
}

function remoteOf({ remote, hybrid, on_site }: Row): Job['remote'] {
	if (hybrid || (remote && on_site)) return 'partial';
	if (remote) return 'full';
	if (on_site) return 'none';
	return 'unknown';
}

function hoursOf(code?: string | null): Job['hours'] {
	const value = code?.toLowerCase() ?? '';
	if (value.startsWith('fulltime')) return 'full';
	if (value.startsWith('parttime')) return 'part';
	return 'unknown';
}

export async function read(slug: string, signal: AbortSignal): Promise<Posting[]> {
	const url = new URL(`https://${slug}.recruitee.com/api/offers/`);
	const { offers: rows } = pageSchema.parse(await getJson(url, signal));
	const prefix = `recruitee-${slug.toLowerCase()}`;
	return readRows(rows, rowSchema).map((row) => ({
		id: `${prefix}-${row.id}`,
		url: isHttps(row.careers_url) ? row.careers_url : '',
		title: row.title,
		places: placesOf(row),
		remote: remoteOf(row),
		hours: hoursOf(row.employment_type_code),
		published: (row.published_at ?? '').slice(0, 10),
		text: () =>
			[row.description, row.requirements]
				.map((part) => cleanMarkup(part ?? ''))
				.filter(Boolean)
				.join('\n\n')
	}));
}
