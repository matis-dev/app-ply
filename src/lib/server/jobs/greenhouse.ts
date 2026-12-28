import { z } from 'zod';
import type { Posting } from './companies';
import { cleanMarkup, getJson, isHttps, readRows } from './get-json';
import { hereIn, remoteIn, type Place } from './places';

const API = 'https://boards-api.greenhouse.io/v1/boards';

const pageSchema = z.object({ jobs: z.array(z.unknown()) });
const officeSchema = z.object({
	name: z.string().default(''),
	location: z.string().nullish()
});
const rowSchema = z.object({
	id: z.union([z.number().int(), z.string().min(1)]),
	title: z.string().trim().min(1),
	absolute_url: z.string(),
	location: z.object({ name: z.string().default('') }).nullish(),
	offices: z.array(officeSchema).default([]),
	first_published: z.string().nullish(),
	updated_at: z.string().nullish(),
	content: z.string().nullish()
});
type Row = z.infer<typeof rowSchema>;

const officeHere = ({ name, location }: z.infer<typeof officeSchema>) =>
	hereIn(location ?? '') ?? hereIn(name);

function placesOf(row: Row): Place[] {
	const names = (row.location?.name ?? '')
		.split(';')
		.map((part) => part.trim())
		.filter(Boolean);
	if (names.length) {
		const checks = names.map((name) => ({ name, here: hereIn(name) }));
		if (checks.some(({ here }) => here !== undefined))
			return checks.map(({ name, here }) => ({ name, here: here !== false }));
		const officeChecks = row.offices.map(officeHere);
		const abroad = officeChecks.length > 0 && officeChecks.every((here) => here === false);
		return names.map((name) => ({ name, here: !abroad }));
	}
	const offices = row.offices.map((office) => ({
		name: (office.location || office.name).trim(),
		here: officeHere(office) !== false
	}));
	return offices.length ? offices : [{ name: '', here: true }];
}

export async function read(
	slug: string,
	signal: AbortSignal,
	withTexts: boolean
): Promise<Posting[]> {
	const url = new URL(`${API}/${slug}/jobs${withTexts ? '?content=true' : ''}`);
	const { jobs: rows } = pageSchema.parse(await getJson(url, signal));
	const prefix = `greenhouse-${slug.toLowerCase()}`;
	return readRows(rows, rowSchema).map((row) => {
		const places = placesOf(row);
		return {
			id: `${prefix}-${row.id}`,
			url: isHttps(row.absolute_url) ? row.absolute_url : '',
			title: row.title,
			places,
			remote: remoteIn(places),
			hours: 'unknown',
			published: (row.first_published || row.updated_at || '').slice(0, 10),
			text: () => cleanMarkup(row.content ?? '')
		};
	});
}
