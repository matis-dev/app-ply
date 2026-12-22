import { m } from '#lib/paraglide/messages.js';

/** `tone` is a class from app.css. The label always stands with it, so colour never says it alone. */
export const verdicts = {
	apply: { label: m.verdict_apply, tone: 'good' },
	consider: { label: m.verdict_consider, tone: 'careful' },
	skip: { label: m.verdict_skip, tone: 'bad' }
};
