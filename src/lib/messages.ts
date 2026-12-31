import { z } from 'zod';

/** What the extension's pages and the helper say to each other. Raise it with every change. */
export const PROTOCOL = 14;
/** The name Chrome knows the helper by. */
export const HELPER = 'app.app_ply.helper';
/** Chrome refuses single messages above 1 MB from a helper, so replies travel in parts. */
export const PART_LENGTH = 700_000;
export const REQUEST_BYTES_MAX = 10_000_000;
export const REPLY_LENGTH_MAX = 40_000_000;

export const requestSchema = z.strictObject({
	version: z.number(),
	task: z.string(),
	body: z.unknown()
});
export const partSchema = z.strictObject({ part: z.string(), last: z.boolean() });
