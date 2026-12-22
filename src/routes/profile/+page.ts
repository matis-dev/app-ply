import type { PageLoad } from './$types';
import { getProfile } from '#lib/storage/db.ts';

export const load: PageLoad = async () => ({ profile: await getProfile() });
