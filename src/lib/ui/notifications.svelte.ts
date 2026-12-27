const VISIBLE_MS = 6000;

let message = $state('');
let timer: ReturnType<typeof setTimeout> | undefined;

export const notification = {
	get message() {
		return message;
	}
};

/**
 * Confirms something that happened. Failures use Problem.svelte, which takes focus instead. Only a
 * `quiet` one is announced here as well.
 */
export function notify(text: string) {
	clearTimeout(timer);
	message = text;
	timer = setTimeout(() => (message = ''), VISIBLE_MS);
}
