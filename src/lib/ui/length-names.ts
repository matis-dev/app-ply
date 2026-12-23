import { m } from '#lib/paraglide/messages.js';
import type { CvLength } from '../schemas';

export const lengthNames: Record<CvLength, () => string> = {
	one: m.doc_length_one,
	more: m.doc_length_more
};
