import { openDB, type IDBPDatabase } from 'idb';
import { z } from 'zod';
import { fail, type Result } from '../errors';
import {
	backupSchema,
	criteriaSchema,
	cvDetailsSchema,
	DISMISSED_MAX,
	dismissedSchema,
	draftSchema,
	jobListSchema,
	lengthSchema,
	photoSchema,
	profileSchema,
	recordSchema,
	settingsSchema,
	templateSchema,
	type ApplicationRecord,
	type Backup,
	type Criteria,
	type CvDetails,
	type CvLength,
	type Draft,
	type JobList,
	type Profile,
	type Settings
} from '../schemas';
import type { TemplateId } from '../templates';

const CURRENT = 'current';
const CV = 'cv';
const PHOTO = 'photo';
const TEMPLATE = 'template';
const LENGTH = 'length';
const LOOK_UP = 'lookUpCompany';
const CRITERIA = 'jobCriteria';
const COMPARE = 'compareJobs';
const DISMISSED = 'dismissedJobs';
const JOBS = 'jobs';
/** When the owner's data last changed, and when it was last saved to a file. */
const CHANGED = 'changed';
const BACKED_UP = 'backedUp';
const BACKUP_EVERY_MS = 7 * 24 * 60 * 60_000;
const STORES = ['settings', 'profile', 'drafts', 'records'];
export const BACKUP_MAX = 200_000_000;
let connection: Promise<IDBPDatabase> | undefined;

function db() {
	// Kept as 'apply' after the rename to app-ply so existing extension data stays intact.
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
export const getCvDetails = () => read('profile', CV, cvDetailsSchema);
export const getPhoto = () => read('profile', PHOTO, photoSchema);
const getChosenTemplate = () => read('profile', TEMPLATE, templateSchema);
/** What new applications start with, and how the profile shows the CV. */
export const getTemplate = async (): Promise<TemplateId> => (await getChosenTemplate()) ?? 'styled';
const getChosenLength = () => read('profile', LENGTH, lengthSchema);
/** What new applications start with, and how the profile shows the CV. */
export const getLength = async (): Promise<CvLength> => (await getChosenLength()) ?? 'one';
const getChosenLookUp = () => read('settings', LOOK_UP, z.boolean());
/** Whether an analysis first searches the web for the company, which costs a second AI run. */
export const getLookUpCompany = async () => (await getChosenLookUp()) ?? true;
export const getJobCriteria = () => read('settings', CRITERIA, criteriaSchema);
const getChosenCompare = () => read('settings', COMPARE, z.boolean());
/** Whether a search ends with an AI run that compares what was found with the profile. */
export const getCompareJobs = async () => (await getChosenCompare()) ?? true;
const getStoredDismissed = () => read('settings', DISMISSED, dismissedSchema);
export const getDismissedJobs = async () => (await getStoredDismissed()) ?? [];
/** The last search. Not part of a backup, because the next search replaces it. */
export const getJobList = () => read('drafts', JOBS, jobListSchema);
export const getDraft = () => read('drafts', CURRENT, draftSchema);
export const getRecord = (id: string) => read('records', id, recordSchema);

const watchers = new Set<() => void>();
/** Calls back whenever the answer of `isBackupDue` may have changed. Returns how to stop. */
export function watchBackup(changed: () => void) {
	watchers.add(changed);
	return () => void watchers.delete(changed);
}
const tellWatchers = () => watchers.forEach((changed) => changed());

async function note(key: string, at = new Date().toISOString()) {
	await (await db()).put('settings', at, key);
	tellWatchers();
}
/** Takes the time the backup was made, so a change right after it still counts as new. */
export const noteBackup = (exportedAt: string) => note(BACKED_UP, exportedAt);

/** Saves something that belongs in a backup. */
async function keep(store: string, value: unknown, key?: string) {
	await (await db()).put(store, value, key);
	await note(CHANGED);
}
async function discard(store: string, key: string) {
	await (await db()).delete(store, key);
	await note(CHANGED);
}

export const saveSettings = async (value: Settings) =>
	keep('settings', settingsSchema.parse(value), CURRENT);
export const saveProfile = async (value: Profile) =>
	keep('profile', profileSchema.parse(value), CURRENT);
export const saveCvDetails = async (value: CvDetails) =>
	keep('profile', cvDetailsSchema.parse(value), CV);
export const savePhoto = async (value: string) => keep('profile', photoSchema.parse(value), PHOTO);
export const saveTemplate = async (value: TemplateId) =>
	keep('profile', templateSchema.parse(value), TEMPLATE);
export const saveLength = async (value: CvLength) =>
	keep('profile', lengthSchema.parse(value), LENGTH);
export const saveLookUpCompany = async (value: boolean) =>
	keep('settings', z.boolean().parse(value), LOOK_UP);
/** Every search saves them, but only a change is something that a backup would miss. */
export async function saveJobCriteria(value: Criteria) {
	const criteria = criteriaSchema.parse(value);
	if (JSON.stringify(criteria) !== JSON.stringify(await getJobCriteria()))
		await keep('settings', criteria, CRITERIA);
}
export const saveCompareJobs = async (value: boolean) =>
	keep('settings', z.boolean().parse(value), COMPARE);
/** Newest last. The oldest are forgotten first; their postings are long gone by then. */
export const saveDismissedJobs = async (ids: string[]) =>
	keep('settings', dismissedSchema.parse(ids.slice(-DISMISSED_MAX)), DISMISSED);
export const saveJobList = async (value: JobList) =>
	void (await (await db()).put('drafts', jobListSchema.parse(value), JOBS));
export const deletePhoto = () => discard('profile', PHOTO);
export const saveDraft = async (value: Draft) =>
	void (await (await db()).put('drafts', draftSchema.parse(value), CURRENT));
export const saveRecord = async (value: ApplicationRecord) =>
	keep('records', recordSchema.parse(value));

/**
 * Changes part of a stored record. A record deleted in another tab stays deleted: nothing is
 * written, and nothing is returned.
 */
export async function updateRecord(
	id: string,
	change: Partial<Omit<ApplicationRecord, 'id'>>
): Promise<ApplicationRecord | undefined> {
	const transaction = (await db()).transaction('records', 'readwrite');
	const stored = recordSchema.safeParse(await transaction.store.get(id)).data;
	if (!stored) return undefined;
	const updated = recordSchema.parse({ ...stored, ...change });
	await transaction.store.put(updated);
	await transaction.done;
	await note(CHANGED);
	return updated;
}

export const deleteRecord = (id: string) => discard('records', id);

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

/** True when there are changes outside a backup, and the last one is a week old or never happened. */
export async function isBackupDue(now = Date.now()): Promise<boolean> {
	const [changed, backedUp] = await Promise.all(
		[CHANGED, BACKED_UP].map((key) => read('settings', key, z.iso.datetime()))
	);
	if (!changed) return false;
	return !backedUp || (changed > backedUp && now - Date.parse(backedUp) > BACKUP_EVERY_MS);
}

/** `unreadable` counts damaged records, which the backup cannot contain. */
export async function exportAll(): Promise<{ backup: Backup; unreadable: number }> {
	const [
		settings,
		lookUpCompany,
		jobCriteria,
		compareJobs,
		dismissedJobs,
		profile,
		cvDetails,
		photo,
		template,
		length,
		draft,
		stored
	] = await Promise.all([
		getSettings(),
		getChosenLookUp(),
		getJobCriteria(),
		getChosenCompare(),
		getStoredDismissed(),
		getProfile(),
		getCvDetails(),
		getPhoto(),
		getChosenTemplate(),
		getChosenLength(),
		getDraft(),
		listRecords()
	]);
	const { records, unreadable } = stored;
	const exportedAt = new Date().toISOString();
	return {
		backup: {
			app: 'app-ply',
			version: 1,
			exportedAt,
			settings,
			lookUpCompany,
			jobCriteria,
			compareJobs,
			dismissedJobs,
			profile,
			cvDetails,
			photo,
			template,
			length,
			draft,
			records
		},
		unreadable
	};
}

export async function readBackup(file: Blob): Promise<Result<Backup>> {
	if (file.size > BACKUP_MAX) return fail('backup-invalid');
	try {
		return { ok: true, data: backupSchema.parse(JSON.parse(await file.text())) };
	} catch {
		return fail('backup-invalid');
	}
}

/** Replaces everything in one transaction: either the whole backup is stored, or nothing changes. */
export async function importAll(backup: Backup) {
	const transaction = (await db()).transaction(STORES, 'readwrite');
	const writes: Promise<unknown>[] = [transaction.done];
	const put = (store: string, value: unknown, key?: string) => {
		if (value !== undefined) writes.push(transaction.objectStore(store).put(value, key));
	};
	try {
		for (const store of STORES) writes.push(transaction.objectStore(store).clear());
		put('settings', backup.settings, CURRENT);
		put('settings', backup.lookUpCompany, LOOK_UP);
		put('settings', backup.jobCriteria, CRITERIA);
		put('settings', backup.compareJobs, COMPARE);
		put('settings', backup.dismissedJobs, DISMISSED);
		put('settings', backup.exportedAt, BACKED_UP);
		put('profile', backup.profile, CURRENT);
		put('profile', backup.cvDetails, CV);
		put('profile', backup.photo, PHOTO);
		put('profile', backup.template, TEMPLATE);
		put('profile', backup.length, LENGTH);
		put('drafts', backup.draft, CURRENT);
		for (const record of backup.records) put('records', record);
		await Promise.all(writes);
	} catch (error) {
		try {
			transaction.abort();
		} catch {
			// The browser has already ended it, for example because the disk is full.
		}
		await Promise.allSettled(writes);
		throw error;
	}
	tellWatchers();
}
