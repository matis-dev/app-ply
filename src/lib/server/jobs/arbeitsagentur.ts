import { z } from 'zod';
import { DAYS_MAX } from '../../jobs';
import { POSTING_MAX, type JobSearch, type JobTexts } from '../../schemas';
import { address, getJson, inTurns, readJobs, whatWorks, type Reply } from './get-json';

/**
 * Germany's public job board. Its interface is not official. What was tested is in
 * docs/plans/2026-12-24-find-jobs.md, which is kept out of git.
 */
const API = 'https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc';
/** The same for everyone, not a secret. */
const HEADERS = { 'X-API-Key': 'jobboerse-jobsuche' };
const PAGE_SIZE = 100;
const PAGES_MAX = 5;
/** The board does not sort by date, so a search that finds too much looks back less far. */
const DAYS = [DAYS_MAX, 14, 7];
const AT_ONCE = 2;
const TEXTS_AT_ONCE = 6;
const PREFIX = 'arbeitsagentur-';
/** A reference can hold a slash, which an id cannot. */
const toId = (reference: string) => PREFIX + Buffer.from(reference).toString('base64url');
const toReference = (id: string) => Buffer.from(id.slice(PREFIX.length), 'base64url');
/** Encoded twice, because the board's website finds no job behind an address with `/` or `%2F`. */
const inAddress = (reference: string) => encodeURIComponent(encodeURIComponent(reference));

/** The board leaves the list out only when it found nothing. */
const pageSchema = z
	.object({
		maxErgebnisse: z.number(),
		ergebnisliste: z.array(z.unknown()).default([]),
		woOutput: z
			.object({ bereinigterOrt: z.string().optional(), suchmodus: z.string().optional() })
			.optional()
	})
	.refine(({ maxErgebnisse, ergebnisliste }) => !maxErgebnisse || ergebnisliste.length);
const rowSchema = z.object({
	referenznummer: z.string(),
	stellenangebotsTitel: z.string(),
	firma: z.string().default(''),
	stellenlokationen: z
		.array(z.object({ adresse: z.object({ ort: z.string().default('') }) }))
		.default([]),
	entfernung: z.number().optional(),
	homeofficemoeglich: z.boolean().optional(),
	homeofficeprozent: z.number().optional(),
	arbeitszeitVollzeit: z.boolean().optional(),
	datumErsteVeroeffentlichung: z.string()
});
type Row = z.infer<typeof rowSchema>;
const detailsSchema = z.object({ stellenangebotsBeschreibung: z.string().trim().min(1) });

function remoteOf({ homeofficemoeglich, homeofficeprozent }: Row) {
	if (homeofficemoeglich === undefined) return 'unknown';
	if (!homeofficemoeglich) return 'none';
	return homeofficeprozent === 100 ? 'full' : 'partial';
}
function hoursOf({ arbeitszeitVollzeit }: Row, wanted: JobSearch['hours']) {
	if (wanted !== 'any') return wanted; // The board has filtered by it.
	if (arbeitszeitVollzeit === undefined) return 'unknown';
	return arbeitszeitVollzeit ? 'full' : 'part';
}

const toJobs = (rows: unknown[], hours: JobSearch['hours']) =>
	readJobs(rows, (raw) => {
		const row = rowSchema.safeParse(raw).data;
		return (
			row && {
				id: toId(row.referenznummer),
				source: 'arbeitsagentur',
				url: `https://www.arbeitsagentur.de/jobsuche/jobdetail/${inAddress(row.referenznummer)}`,
				title: row.stellenangebotsTitel.slice(0, 300),
				company: row.firma.slice(0, 300),
				place: [...new Set(row.stellenlokationen.map(({ adresse }) => adresse.ort))]
					.filter(Boolean)
					.slice(0, 3)
					.join(', '),
				distance: row.entfernung,
				remote: remoteOf(row),
				hours: hoursOf(row, hours),
				published: row.datumErsteVeroeffentlichung
			}
		);
	});

export async function search(wanted: JobSearch, signal: AbortSignal): Promise<Reply> {
	const { titles, place, remoteGermany, hours, noAgencies } = wanted;
	const ask = async (title: string, near: JobSearch['place'], days: number, page: number) =>
		pageSchema.parse(
			await getJson(
				address(`${API}/v6/jobs`, {
					was: title,
					wo: near?.name,
					umkreis: near?.radius,
					arbeitszeit: { any: undefined, full: 'vz', part: 'tz' }[hours],
					zeitarbeit: noAgencies ? 'false' : undefined,
					pav: noAgencies ? 'false' : undefined,
					veroeffentlichtseit: days,
					size: PAGE_SIZE,
					page
				}),
				signal,
				HEADERS
			)
		);
	const everything = async ({ title, near }: { title: string; near: JobSearch['place'] }) => {
		let days = DAYS[0];
		let first = await ask(title, near, days, 1);
		for (const fewer of DAYS.slice(1)) {
			if (first.maxErgebnisse <= PAGES_MAX * PAGE_SIZE) break;
			days = fewer;
			first = await ask(title, near, days, 1);
		}
		const pages = Math.min(PAGES_MAX, Math.ceil(first.maxErgebnisse / PAGE_SIZE));
		const others = Array.from({ length: Math.max(0, pages - 1) }, (_, index) => index + 2);
		const rest = await whatWorks(others, AT_ONCE, (page) => ask(title, near, days, page));
		const jobs = toJobs(
			[first, ...rest.replies].flatMap(({ ergebnisliste }) => ergebnisliste),
			hours
		);
		return {
			days,
			complete: rest.complete,
			ids: jobs.map(({ id }) => id),
			more: first.maxErgebnisse > PAGES_MAX * PAGE_SIZE,
			// Without a place, the search is for home office only, which the board cannot filter by.
			jobs: near ? jobs : jobs.filter(({ remote }) => remote === 'full' || remote === 'partial'),
			place: near && placeOf(first)
		};
	};
	const searches = titles.flatMap((title) => [
		...(place ? [{ title, near: place }] : []),
		...(remoteGermany ? [{ title, near: undefined }] : [])
	]);
	const { replies: found, complete } = await whatWorks(searches, AT_ONCE, everything);
	if (!found.length) throw new Error('no answer');
	return {
		jobs: found.flatMap(({ jobs }) => jobs),
		complete: complete && found.every((search) => search.complete),
		received: new Set(found.flatMap(({ ids }) => ids)).size,
		more: found.some(({ more }) => more),
		days: Math.min(...found.map(({ days }) => days)),
		place: found.find((search) => search.place !== undefined)?.place
	};
}

const placeOf = ({ woOutput }: z.infer<typeof pageSchema>) =>
	woOutput?.suchmodus === 'UNGUELTIG' ? null : woOutput?.bereinigterOrt?.slice(0, 300);

/** The search leaves the texts out. Jobs of the other boards have theirs, so they are skipped. */
export async function texts(ids: string[], signal: AbortSignal): Promise<JobTexts> {
	const ours = ids.filter((id) => id.startsWith(PREFIX));
	const found = await inTurns(ours, TEXTS_AT_ONCE, async (id) => {
		const reference = encodeURIComponent(toReference(id).toString('base64'));
		const url = `${API}/v4/jobdetails/${reference}`;
		const reply = await getJson(new URL(url), signal, HEADERS).catch(() => undefined);
		const text = detailsSchema.safeParse(reply).data?.stellenangebotsBeschreibung;
		return text ? [{ id, text: text.slice(0, POSTING_MAX) }] : [];
	});
	return found.flat();
}
