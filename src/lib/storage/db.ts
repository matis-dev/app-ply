import { openDB, type IDBPDatabase } from 'idb';
import type { z } from 'zod';
import {
	draftSchema,
	profileSchema,
	recordSchema,
	settingsSchema,
	type ApplicationRecord,
	type Draft,
	type Profile,
	type Settings
} from '../schemas';

const CURRENT = 'current';
let connection: Promise<IDBPDatabase> | undefined;

function db() {
	connection ??= openDB('apply', 1, {
		upgrade(database) {
			for (const store of ['settings', 'profile', 'drafts']) database.createObjectStore(store);
			database.createObjectStore('records', { keyPath: 'id' });
		}
	}).catch((error: unknown) => {
		connection = undefined;
		throw error;
	});
	return connection;
}

/** Stored data is parsed on the way out as well as in: anything could have edited it. */
async function read<T>(store: string, key: string, schema: z.ZodType<T>): Promise<T | undefined> {
	return schema.safeParse(await (await db()).get(store, key)).data;
}

export const getSettings = () => read('settings', CURRENT, settingsSchema);
export const getProfile = () => read('profile', CURRENT, profileSchema);
export const getDraft = () => read('drafts', CURRENT, draftSchema);
export const getRecord = (id: string) => read('records', id, recordSchema);

export const saveSettings = async (value: Settings) =>
	void (await (await db()).put('settings', settingsSchema.parse(value), CURRENT));
export const saveProfile = async (value: Profile) =>
	void (await (await db()).put('profile', profileSchema.parse(value), CURRENT));
export const saveDraft = async (value: Draft) =>
	void (await (await db()).put('drafts', draftSchema.parse(value), CURRENT));
export const saveRecord = async (value: ApplicationRecord) =>
	void (await (await db()).put('records', recordSchema.parse(value)));

export const deleteRecord = async (id: string) => (await db()).delete('records', id);

/** Newest first. `unreadable` counts rows that no longer match the schema. */
export async function listRecords() {
	const rows: unknown[] = await (await db()).getAll('records');
	const records = rows
		.map((row) => recordSchema.safeParse(row).data)
		.filter((record) => record !== undefined)
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	return { records, unreadable: rows.length - records.length };
}

const withoutHash = (url: string) => url.replace(/#.*$/, '');

export async function findRecordByUrl(url: string) {
	const { records } = await listRecords();
	return records.find((record) => record.url && withoutHash(record.url) === withoutHash(url));
}

/** Asks the browser not to clear our data when the disk runs low. */
export async function requestPersistence(): Promise<boolean> {
	try {
		return await navigator.storage.persist();
	} catch {
		return false;
	}
}
