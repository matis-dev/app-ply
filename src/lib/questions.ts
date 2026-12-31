import {
	QUESTIONS_MAX,
	type ApplicationQuestions,
	type ApplicationRecord,
	type Question,
	type QuestionsReply
} from './schemas';
import type { RecordChange } from './storage/db';

type Stored = Pick<ApplicationRecord, 'questions'>;

export const noQuestions: ApplicationQuestions = { pasted: '', list: [], running: false };

/** One spelling for the same question, whatever its spaces and capitals. */
const textKey = ({ text }: Pick<Question, 'text'>) =>
	text.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Puts what was read from a form behind the questions that are there. One that is there already
 * stays as it is, with its notes and its answer. `leftOut` counts those beyond the limit.
 */
export function addQuestions(
	list: Question[],
	{ shared, questions }: QuestionsReply
): { list: Question[]; added: Question[]; leftOut: number } {
	const known = new Set(list.map(textKey));
	const fresh = questions.filter((question) => {
		const key = textKey(question);
		return !known.has(key) && known.add(key);
	});
	const added = fresh
		.slice(0, QUESTIONS_MAX - list.length)
		.map((question) => ({ ...question, id: crypto.randomUUID(), shared, details: '' }));
	return { list: [...list, ...added], added, leftOut: fresh.length - added.length };
}

const changeIn = (list: Question[], id: string | undefined, change: Partial<Question>) =>
	list.map((question) => (question.id === id ? { ...question, ...change } : question));

/** Changes one question and nothing else. Does nothing when it was removed, also in another tab. */
export function changeQuestion(
	{ questions }: Stored,
	id: string,
	change: Partial<Omit<Question, 'id'>>
): RecordChange | undefined {
	if (!questions?.list.some((question) => question.id === id)) return undefined;
	return { questions: { ...questions, list: changeIn(questions.list, id, change) } };
}

/** Ends the run, and changes the question it was for, if that is still there. */
export const endRun = (
	{ questions = noQuestions }: Stored,
	id?: string,
	change: Partial<Omit<Question, 'id'>> = {}
): RecordChange & { questions: ApplicationQuestions } => ({
	questions: { ...questions, list: changeIn(questions.list, id, change), running: false }
});

export function removeQuestion({ questions }: Stored, id: string): RecordChange | undefined {
	return (
		questions && {
			questions: { ...questions, list: questions.list.filter((question) => question.id !== id) }
		}
	);
}

/** Whether there is anything true to write from. Without it, the AI could only invent. */
export const canWrite = ({ support, details }: Pick<Question, 'support' | 'details'>) =>
	support !== 'yours' && (support !== 'none' || !!details.trim());

/** Characters are counted the way a form field with a limit counts them. */
export const countText = (text: string) => ({
	words: text.split(/\s+/).filter(Boolean).length,
	characters: text.length
});
