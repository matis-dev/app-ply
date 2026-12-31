import { readFileSync } from 'node:fs';

type Samples = Record<
	| 'analysis'
	| 'research'
	| 'startups'
	| 'match'
	| 'letter'
	| 'letterRevised'
	| 'cv'
	| 'cvRevised'
	| 'cvDetails'
	| 'questions'
	| 'answer'
	| 'answerRevised'
	| 'profile',
	unknown
>;
const file = new URL('./replies.json', import.meta.url);
const samples = JSON.parse(readFileSync(file, 'utf8')) as Samples;

/** The behaviour a test asks for with a [[fake:...]] marker in the prompt. */
export const modeOf = (input: string) => /\[\[fake:([\w-]+)\]\]/.exec(input)?.[1];

/** Each task is recognised by a field only its schema has. A revision gets its own answer. */
export function answerFor(schema: string, input: string) {
	const revised = /<request-/.test(input);
	if (schema.includes('verdict')) return samples.analysis;
	if (schema.includes('findings')) return samples.research;
	if (schema.includes('startups')) return samples.startups;
	if (schema.includes('ratings')) return samples.match;
	if (schema.includes('greeting')) return samples[revised ? 'letterRevised' : 'letter'];
	if (schema.includes('recommended')) return samples.questions;
	if (schema.includes('"answer"')) return samples[revised ? 'answerRevised' : 'answer'];
	if (schema.includes('employer')) return samples.cvDetails;
	if (schema.includes('bullets')) return samples[revised ? 'cvRevised' : 'cv'];
	return samples.profile;
}
