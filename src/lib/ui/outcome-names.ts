import { m } from '#lib/paraglide/messages.js';
import type { OutcomeType } from '../schemas';

export const outcomeNames: Record<OutcomeType, () => string> = {
	interview: m.outcome_interview,
	offer: m.outcome_offer,
	rejected: m.outcome_rejected,
	withdrawn: m.outcome_withdrawn
};
