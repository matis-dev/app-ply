import { describe, expect, it } from 'vitest';
import { questions, questionsFound, record } from '../../tests/samples.ts';
import {
	addQuestions,
	canWrite,
	changeQuestion,
	countText,
	endRun,
	noQuestions,
	removeQuestion
} from './questions';
import { QUESTIONS_MAX, questionsReply, recordSchema, type Question } from './schemas';

const stored = { ...record, questions: { pasted: 'more', list: questions, running: true } };
const texts = (list: Question[]) => list.map(({ text }) => text);

describe('questions of an application', () => {
	it('adds what was read in its order, with the shared rule, ids of its own, and empty notes', () => {
		const { list, added, leftOut } = addQuestions([], questionsFound);
		expect(texts(list)).toEqual(texts(questions));
		expect(added).toEqual(list);
		expect(leftOut).toBe(0);
		expect(new Set(list.map(({ id }) => id)).size).toBe(3);
		for (const question of list)
			expect(question).toMatchObject({ shared: 'Answer only one of the questions.', details: '' });
		const saved = { ...record, questions: { ...noQuestions, list } };
		expect(recordSchema.safeParse(saved).success).toBe(true);
	});
	it('keeps a question that is there, with its notes and its answer, and adds only new ones', () => {
		const answered = {
			...questions[0],
			details: 'My notes',
			answer: { current: 'My answer', request: '' }
		};
		const again = {
			shared: 'Another rule.',
			questions: [
				{ ...questionsFound.questions[0], text: `  ${answered.text.toUpperCase()}\n` },
				{ ...questionsFound.questions[1], text: 'Why us?' },
				{ ...questionsFound.questions[1], text: 'Why  us?' }
			]
		};
		const { list, added } = addQuestions([answered], again);
		expect(list[0]).toEqual(answered);
		expect(texts(added)).toEqual(['Why us?']);
		expect(added[0].shared).toBe('Another rule.');
		expect(list).toHaveLength(2);
	});
	it('stops at the limit and says how many did not fit', () => {
		const full = Array.from({ length: QUESTIONS_MAX - 1 }, (_, index) => ({
			...questions[0],
			text: `Question ${index}`
		}));
		const { list, added, leftOut } = addQuestions(full, questionsFound);
		expect(list).toHaveLength(QUESTIONS_MAX);
		expect(texts(added)).toEqual([questions[0].text]);
		expect(leftOut).toBe(2);
	});
	it('takes a form with more questions than an application holds, and says how many did not fit', () => {
		const questions = Array.from({ length: 45 }, (_, index) => ({
			...questionsFound.questions[0],
			text: `Question ${index}`
		}));
		const { list, leftOut } = addQuestions([], questionsReply.parse({ shared: '', questions }));
		expect(list).toHaveLength(30);
		expect(leftOut).toBe(15);
	});
	it('changes one question and leaves the others and the pasted text alone', () => {
		const changed = changeQuestion(stored, questions[1].id, { details: 'A bug in the scheduler' });
		expect(changed).toEqual({
			questions: {
				pasted: 'more',
				running: true,
				list: [questions[0], { ...questions[1], details: 'A bug in the scheduler' }, questions[2]]
			}
		});
	});
	it('ends a run with its answer, without one, and when the question or all of them are gone', () => {
		const answer = { current: 'Done', request: '' };
		const [first, ...others] = questions;
		expect(endRun(stored, first.id, { answer }).questions).toEqual({
			pasted: 'more',
			list: [{ ...first, answer }, ...others],
			running: false
		});
		const ended = { ...stored.questions, running: false };
		expect(endRun(stored).questions).toEqual(ended);
		expect(endRun(stored, record.id, { answer }).questions).toEqual(ended);
		expect(endRun(record).questions).toEqual(noQuestions);
	});
	it('does not bring back a question that was removed', () => {
		const removed = removeQuestion(stored, questions[1].id);
		expect(removed?.questions?.list).toEqual([questions[0], questions[2]]);
		const after = { ...stored, ...removed };
		expect(changeQuestion(after, questions[1].id, { details: 'late' })).toBeUndefined();
		expect(changeQuestion(record, questions[1].id, { details: 'late' })).toBeUndefined();
		expect(removeQuestion(record, questions[1].id)).toBeUndefined();
	});
	it.each([
		['good', '', true],
		['partial', '', true],
		['none', '', false],
		['none', ' \n', false],
		['none', 'I rewrote the parser.', true],
		['yours', 'I want 70,000.', false]
	] as const)('support "%s" with the notes "%s" can be written: %s', (support, details, can) => {
		expect(canWrite({ support, details })).toBe(can);
	});
	it.each([
		['', 0, 0],
		['  \n', 0, 3],
		['Für Ärzte', 2, 9],
		['One line.\n\nAnother one.', 4, 23],
		['Hi 👋', 2, 5]
	])('counts "%s"', (text, words, characters) => {
		expect(countText(text)).toEqual({ words, characters });
	});
});
