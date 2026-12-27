import { currentOutcome, isClosing } from './outcomes';
import type { ApplicationRecord } from './schemas';

type Application = Pick<ApplicationRecord, 'status' | 'documents' | 'outcomes'>;
type Versions = { de?: unknown; en?: unknown };

const written = (versions?: Versions) => !!(versions?.de ?? versions?.en);

/** Which documents have a text, in either language. */
export function documentsReady({ documents }: Application): 'none' | 'letter' | 'cv' | 'both' {
	const letter = written(documents?.letter);
	const cv = written(documents?.cv);
	if (letter && cv) return 'both';
	if (letter) return 'letter';
	return cv ? 'cv' : 'none';
}

/** What is left to do for an application: the letter first, then the CV, then sending both. */
export function nextStep(application: Application): 'letter' | 'cv' | 'send' | 'wait' | 'done' {
	if (application.status === 'applied') {
		const latest = currentOutcome(application.outcomes);
		return latest && isClosing(latest.type) ? 'done' : 'wait';
	}
	const ready = documentsReady(application);
	if (ready === 'both') return 'send';
	return ready === 'letter' ? 'cv' : 'letter';
}
