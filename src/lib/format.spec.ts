import { expect, it } from 'vitest';
import { formatDate } from './format';

it('writes the date in the interface language', () => {
	expect(formatDate('2026-12-01T10:00:00.000Z')).toBe('Dec 1, 2026');
});
