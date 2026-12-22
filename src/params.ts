import { defineParams } from '@sveltejs/kit/params';
import { z } from 'zod';
import { sections } from './lib/sections.ts';

/** Which addresses exist: anything else in these places is "not found". */
export const params = defineParams({
	documentType: z.enum(['letter', 'cv']),
	profileSection: z.enum(sections)
});
