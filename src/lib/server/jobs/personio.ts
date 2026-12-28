import { DOMParser } from 'linkedom';
import type { Job } from '../../schemas';
import type { Posting } from './companies';
import { cleanMarkup, getText } from './get-json';
import { hereIn, remoteIn, type Place } from './places';

type Part = { name: string; value: string };
type Row = {
	id: string;
	title: string;
	offices: string[];
	schedule: string;
	createdAt: string;
	parts: Part[];
};

const HOURS: Record<string, Job['hours']> = {
	'full-time': 'full',
	'part-time': 'part'
};

type XmlElement = { tagName: string; textContent: string; children: Iterable<XmlElement> };

const child = (element: XmlElement, tag: string) =>
	[...element.children].find(({ tagName }) => tagName === tag);
const text = (element: XmlElement, tag: string) => child(element, tag)?.textContent.trim() ?? '';

function parseFeed(xml: string): Row[] {
	const root = new DOMParser().parseFromString(xml, 'text/xml')
		.documentElement as XmlElement | null;
	if (root?.tagName !== 'workzag-jobs') throw new Error('format changed');
	const children = [...root.children];
	const positions = children.filter(({ tagName }) => tagName === 'position');
	if (children.length && !positions.length) throw new Error('format changed');
	const rows: Row[] = [];
	for (const position of positions) {
		const id = text(position, 'id');
		const title = text(position, 'name');
		if (!/^\d+$/.test(id) || !title) continue;
		const mainOffice = text(position, 'office');
		const extra = child(position, 'additionalOffices');
		const extraOffices = extra
			? [...extra.children]
					.filter(({ tagName }) => tagName === 'office')
					.map((office) => office.textContent.trim())
			: [];
		const descriptions = child(position, 'jobDescriptions');
		const parts = descriptions
			? [...descriptions.children]
					.filter(({ tagName }) => tagName === 'jobDescription')
					.map((part) => ({
						name: text(part, 'name'),
						value: text(part, 'value')
					}))
			: [];
		rows.push({
			id,
			title,
			offices: [mainOffice, ...extraOffices].filter(Boolean),
			schedule: text(position, 'schedule').toLowerCase(),
			createdAt: text(position, 'createdAt'),
			parts
		});
	}
	if (positions.length && !rows.length) throw new Error('format changed');
	return rows;
}

const formatParts = (parts: Part[]) =>
	parts
		.flatMap(({ name, value }) => {
			const body = cleanMarkup(value);
			return body ? [[name, body].filter(Boolean).join('\n')] : [];
		})
		.join('\n\n');

const placesOf = (offices: string[]): Place[] =>
	offices.length
		? offices.map((name) => ({ name, here: hereIn(name) !== false }))
		: [{ name: '', here: true }];

async function load(slug: string, language: 'de' | 'en', signal: AbortSignal) {
	const url = new URL(`https://${slug}.jobs.personio.de/xml?language=${language}`);
	return parseFeed(await getText(url, signal, { accept: 'application/xml, text/xml' }));
}

export async function read(
	slug: string,
	signal: AbortSignal,
	withTexts: boolean
): Promise<Posting[]> {
	const [german, english] = withTexts
		? await Promise.all([load(slug, 'de', signal), load(slug, 'en', signal)])
		: [await load(slug, 'de', signal), []];
	const englishParts = new Map(english.map(({ id, parts }) => [id, parts]));
	const host = slug.toLowerCase();
	return german.map((row) => {
		const places = placesOf(row.offices);
		return {
			id: `personio-${host}-${row.id}`,
			url: `https://${host}.jobs.personio.de/job/${row.id}`,
			title: row.title,
			places,
			remote: remoteIn(places),
			hours: HOURS[row.schedule] ?? 'unknown',
			published: row.createdAt.slice(0, 10),
			text: () => formatParts(row.parts) || formatParts(englishParts.get(row.id) ?? [])
		};
	});
}
