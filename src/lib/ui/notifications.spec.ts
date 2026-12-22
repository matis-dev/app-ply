import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { notification, notify } from './notifications.svelte.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('shows a message, then clears it', () => {
	notify('Saved.');
	expect(notification.message).toBe('Saved.');
	vi.advanceTimersByTime(6000);
	expect(notification.message).toBe('');
});
it('gives a newer message its full time', () => {
	notify('First');
	vi.advanceTimersByTime(5000);
	notify('Second');
	vi.advanceTimersByTime(5000);
	expect(notification.message).toBe('Second');
});
