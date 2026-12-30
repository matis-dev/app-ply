import { POSTING_MAX, type JobSearch } from '../../schemas';
import { textOf } from '../fetch-posting';
import { cleanMarkup } from './get-json';

/** What the two boards for remote jobs have in common. Both name the countries a job is open to. */
export type RemoteRow = {
	title: string;
	company: string;
	/** Empty when the job is open to everyone. */
	countries: string[];
	hours: 'full' | 'part' | 'unknown';
	html: string;
};
const COUNTRIES_MAX = 3;

export const toRemoteJob = ({ title, company, countries, hours, html }: RemoteRow) => ({
	title: textOf(title).slice(0, 300),
	company: textOf(company).slice(0, 300),
	place: [
		...countries.slice(0, COUNTRIES_MAX),
		...(countries.length > COUNTRIES_MAX ? ['…'] : [])
	].join(', '),
	remote: 'full',
	hours,
	text: cleanMarkup(html).slice(0, POSTING_MAX)
});

/** A job open to Germany alone is one in Germany; any other that is open to it is one in Europe. */
export const isWanted = (
	{ countries, hours }: RemoteRow,
	{ remoteGermany, remoteEurope, hours: wanted }: JobSearch
) => {
	const onlyGermany = countries.length === 1 && countries[0] === 'Germany';
	return (
		(onlyGermany ? remoteGermany : remoteEurope) &&
		(wanted === 'any' || hours === 'unknown' || hours === wanted)
	);
};
