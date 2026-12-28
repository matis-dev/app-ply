import { openDB, type IDBPDatabase, type IDBPTransaction } from 'idb';
import { z } from 'zod';
import { fromBase64, toBase64 } from '../base64';
import { fail, type Result } from '../errors';
import { knownJobs, linkKey } from '../jobs';
import {
	backupSchema,
	CERTIFICATES_MAX,
	CERTIFICATES_MAX_BYTES,
	certificatesSchema,
	COMPANIES_MAX,
	companiesSchema,
	companyRequest,
	companySchema,
	criteriaSchema,
	cvDetailsSchema,
	DISMISSED_MAX,
	followKey,
	dismissedSchema,
	draftSchema,
	jobListSchema,
	lengthSchema,
	photoSchema,
	profileSchema,
	recordSchema,
	sentSchema,
	settingsSchema,
	templateSchema,
	type ApplicationRecord,
	type Backup,
	type Certificate,
	type Company,
	type CompanyRequest,
	type Criteria,
	type CvDetails,
	type CvLength,
	type Draft,
	type JobList,
	type Profile,
	type SentFile,
	type SentFiles,
	type Settings
} from '../schemas';
import type { TemplateId } from '../templates';

const CURRENT = 'current';
const CV = 'cv';
const PHOTO = 'photo';
const TEMPLATE = 'template';
const LENGTH = 'length';
const CERTIFICATES = 'certificates';
/** Each file has its own key, so the list loads without them. */
const fileKey = (id: string) => `certificate-${id}`;
const sentKey = (id: string) => `sent-${id}`;
const LOOK_UP = 'lookUpCompany';
const CRITERIA = 'jobCriteria';
const COMPARE = 'compareJobs';
const DISMISSED = 'dismissedJobs';
const COMPANIES = 'companies';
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
export const getCertificates = async () =>
	(await read('profile', CERTIFICATES, certificatesSchema)) ?? [];
const getCertificateFile = ({ id }: Certificate) =>
	read('profile', fileKey(id), z.instanceof(Uint8Array));
const getChosenLookUp = () => read('settings', LOOK_UP, z.boolean());
/** Whether an analysis first searches the web for the company, which costs a second AI run. */
export const getLookUpCompany = async () => (await getChosenLookUp()) ?? true;
export const getJobCriteria = () => read('settings', CRITERIA, criteriaSchema);
const getChosenCompare = () => read('settings', COMPARE, z.boolean());
/** Whether a search ends with an AI run that compares what was found with the profile. */
export const getCompareJobs = async () => (await getChosenCompare()) ?? true;
const getStoredDismissed = () => read('settings', DISMISSED, dismissedSchema);
export const getDismissedJobs = async () => (await getStoredDismissed()) ?? [];
const getStoredCompanies = () => read('settings', COMPANIES, companiesSchema);
export const getCompanies = async () => (await getStoredCompanies()) ?? [];
/** The last search. Not part of a backup, because the next search replaces it. */
export const getJobList = () => read('drafts', JOBS, jobListSchema);
export const getDraft = () => read('drafts', CURRENT, draftSchema);
export const getRecord = (id: string) => read('records', id, recordSchema);
export const getSent = (id: string) => read('profile', sentKey(id), sentSchema);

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

/** Runs a write across `stores` and records `CHANGED`, or rolls everything back on error. */
async function writeIn<T>(
	stores: string[],
	act: (transaction: IDBPTransaction<unknown, string[], 'readwrite'>) => Promise<T | undefined>
): Promise<T | undefined> {
	const transaction = (await db()).transaction([...stores, 'settings'], 'readwrite');
	try {
		const result = await act(transaction);
		if (result === undefined) return undefined;
		await transaction.objectStore('settings').put(new Date().toISOString(), CHANGED);
		await transaction.done;
		tellWatchers();
		return result;
	} catch (error) {
		try {
			transaction.abort();
		} catch {
			// The browser has already ended it, for example because the disk is full.
		}
		await transaction.done.catch(() => {});
		throw error;
	}
}

type CertificateChange = {
	list: Certificate[];
	/** Without bytes, the file is deleted. */
	file?: { id: string; bytes?: Uint8Array };
};
/**
 * Changes the list and its files together, or not at all. The list is read inside the transaction,
 * so nothing that another tab does at the same time is lost.
 */
const changeCertificates = (
	change: (list: Certificate[]) => CertificateChange | undefined
): Promise<Certificate[] | undefined> =>
	writeIn(['profile'], async (transaction) => {
		const store = transaction.objectStore('profile');
		const stored = certificatesSchema.safeParse(await store.get(CERTIFICATES)).data;
		const changed = change(stored ?? []);
		if (!changed) return undefined;
		const { list, file } = changed;
		if (file?.bytes) await store.put(file.bytes, fileKey(file.id));
		else if (file) await store.delete(fileKey(file.id));
		await store.put(certificatesSchema.parse(list), CERTIFICATES);
		return list;
	});

export async function addCertificate({
	name,
	pages,
	bytes
}: {
	name: string;
	pages: number;
	bytes: Uint8Array;
}): Promise<Result<Certificate[]>> {
	const added = { id: crypto.randomUUID(), name, pages, size: bytes.length };
	const list = await changeCertificates((stored) => {
		const list = [...stored, added];
		const total = list.reduce((sum, { size }) => sum + size, 0);
		if (list.length > CERTIFICATES_MAX || total > CERTIFICATES_MAX_BYTES) return undefined;
		return { list, file: { id: added.id, bytes } };
	});
	return list ? { ok: true, data: list } : fail('certificates-full');
}

/** Swaps it with its neighbour. Past either end, nothing changes. */
export async function moveCertificate(id: string, by: 1 | -1): Promise<Certificate[]> {
	const moved = await changeCertificates((stored) => {
		const from = stored.findIndex((certificate) => certificate.id === id);
		const neighbour = stored[from + by];
		if (from < 0 || !neighbour) return undefined;
		return { list: stored.with(from + by, stored[from]).with(from, neighbour) };
	});
	return moved ?? getCertificates();
}

export const removeCertificate = async (id: string): Promise<Certificate[]> =>
	(await changeCertificates((stored) => ({
		list: stored.filter((certificate) => certificate.id !== id),
		file: { id }
	})))!;

const changeCompanies = (
	change: (list: Company[]) => Company[] | undefined
): Promise<Company[] | undefined> =>
	writeIn([], async (transaction) => {
		const store = transaction.objectStore('settings');
		const stored = companiesSchema.safeParse(await store.get(COMPANIES)).data ?? [];
		const next = change(stored);
		if (!next) return undefined;
		await store.put(companiesSchema.parse(next), COMPANIES);
		return next;
	});

export async function followCompany(company: Company): Promise<Company[]> {
	const valid = companySchema.parse(company);
	const saved = await changeCompanies((stored) => {
		if (
			stored.length >= COMPANIES_MAX ||
			stored.some((known) => followKey(known) === followKey(valid))
		)
			return undefined;
		return [...stored, valid];
	});
	return saved ?? getCompanies();
}

export async function unfollowCompany(target: CompanyRequest): Promise<Company[]> {
	const valid = companyRequest.parse(target);
	const saved = await changeCompanies((stored) => {
		const next = stored.filter((known) => followKey(known) !== followKey(valid));
		return next.length === stored.length ? undefined : next;
	});
	return saved ?? getCompanies();
}

/** In the order of the list. Nothing if one of them is missing, so that none is left out unseen. */
export async function getCertificateFiles(ids: string[]): Promise<Uint8Array[] | undefined> {
	const wanted = (await getCertificates()).filter(({ id }) => ids.includes(id));
	const files = (await Promise.all(wanted.map(getCertificateFile))).filter(
		(file) => file !== undefined
	);
	return files.length === ids.length ? files : undefined;
}

export type RecordChange = Partial<Omit<ApplicationRecord, 'id'>>;

/**
 * Changes part of a stored record. A record deleted in another tab stays deleted: nothing is
 * written, and nothing is returned. A function reads the latest stored record inside the
 * transaction and may return nothing to leave it unchanged.
 */
export function updateRecord(
	id: string,
	change: RecordChange | ((stored: ApplicationRecord) => RecordChange | undefined)
): Promise<ApplicationRecord | undefined> {
	return writeIn(['records'], async (transaction) => {
		const records = transaction.objectStore('records');
		const stored = recordSchema.safeParse(await records.get(id)).data;
		if (!stored) return undefined;
		const patch = typeof change === 'function' ? change(stored) : change;
		if (!patch) return undefined;
		const updated = recordSchema.parse({ ...stored, ...patch });
		await records.put(updated);
		return updated;
	});
}

/** Stores the files only if the application still exists and is still marked as applied. */
export function saveSent(id: string, files: SentFile[]): Promise<SentFiles | undefined> {
	const sent = sentSchema.parse({ savedAt: new Date().toISOString(), files });
	return writeIn(['records', 'profile'], async (transaction) => {
		const stored = recordSchema.safeParse(await transaction.objectStore('records').get(id)).data;
		if (stored?.status !== 'applied') return undefined;
		await transaction.objectStore('profile').put(sent, sentKey(id));
		return sent;
	});
}

/** Sets the status back and removes any follow-up day, outcomes, and kept files together, or changes nothing. */
export const undoApplied = (id: string): Promise<ApplicationRecord | undefined> =>
	writeIn(['records', 'profile'], async (transaction) => {
		const records = transaction.objectStore('records');
		const stored = recordSchema.safeParse(await records.get(id)).data;
		if (!stored) return undefined;
		const updated = recordSchema.parse({
			...stored,
			status: 'considering',
			appliedAt: undefined,
			followUpOn: undefined,
			outcomes: undefined
		});
		await records.put(updated);
		await transaction.objectStore('profile').delete(sentKey(id));
		return updated;
	});

export const deleteRecord = async (id: string) => {
	await writeIn(['records', 'profile'], async (transaction) => {
		await transaction.objectStore('records').delete(id);
		await transaction.objectStore('profile').delete(sentKey(id));
		return true;
	});
};

/** Newest first. `unreadable` counts rows that no longer match the schema. */
export async function listRecords() {
	const rows: unknown[] = await (await db()).getAll('records');
	const records = rows
		.map((row) => recordSchema.safeParse(row).data)
		.filter((record) => record !== undefined)
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	return { records, unreadable: rows.length - records.length };
}

export const getKnownJobs = async () => knownJobs((await listRecords()).records);

export const findRecordByUrl = async (url: string) =>
	(await getKnownJobs()).byLink.get(linkKey(url));

/** True when there are changes outside a backup, and the last one is a week old or never happened. */
export async function isBackupDue(now = Date.now()): Promise<boolean> {
	const [changed, backedUp] = await Promise.all(
		[CHANGED, BACKED_UP].map((key) => read('settings', key, z.iso.datetime()))
	);
	if (!changed) return false;
	return !backedUp || (changed > backedUp && now - Date.parse(backedUp) > BACKUP_EVERY_MS);
}

/** `unreadable` counts damaged records and certificates, which the backup cannot contain. */
export async function exportAll(): Promise<{ backup: Backup; unreadable: number }> {
	const [
		settings,
		lookUpCompany,
		jobCriteria,
		compareJobs,
		dismissedJobs,
		companies,
		profile,
		cvDetails,
		photo,
		template,
		length,
		draft,
		stored,
		listed
	] = await Promise.all([
		getSettings(),
		getChosenLookUp(),
		getJobCriteria(),
		getChosenCompare(),
		getStoredDismissed(),
		getStoredCompanies(),
		getProfile(),
		getCvDetails(),
		getPhoto(),
		getChosenTemplate(),
		getChosenLength(),
		getDraft(),
		listRecords(),
		getCertificates()
	]);
	const files = await Promise.all(listed.map(getCertificateFile));
	const certificates = listed.flatMap(({ id, name, pages }, index) => {
		const file = files[index];
		return file ? [{ id, name, pages, data: toBase64(file) }] : [];
	});
	const { records } = stored;
	const database = await db();
	const rawSent = await Promise.all(
		records.map(async ({ id }) => {
			const raw: unknown = await database.get('profile', sentKey(id));
			return { id, raw };
		})
	);
	const sent: NonNullable<Backup['sent']> = [];
	let unreadableSent = 0;
	for (const { id, raw } of rawSent) {
		if (raw === undefined) continue;
		const parsed = sentSchema.safeParse(raw);
		if (!parsed.success) {
			unreadableSent++;
			continue;
		}
		sent.push({
			id,
			savedAt: parsed.data.savedAt,
			files: parsed.data.files.map(({ type, name, bytes }) => ({
				type,
				name,
				data: toBase64(bytes)
			}))
		});
	}
	const unreadable = stored.unreadable + listed.length - certificates.length + unreadableSent;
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
			companies: companies?.length ? companies : undefined,
			profile,
			cvDetails,
			photo,
			certificates: certificates.length ? certificates : undefined,
			sent: sent.length ? sent : undefined,
			template,
			length,
			draft,
			records
		},
		unreadable
	};
}

/** Packs a backup into a JSON file, refusing one that would be too large to restore. */
export function toBackupFile(backup: Backup, max = BACKUP_MAX): Result<Blob> {
	try {
		const file = new Blob([JSON.stringify(backup)], { type: 'application/json' });
		return file.size > max ? fail('backup-too-large') : { ok: true, data: file };
	} catch {
		return fail('backup-too-large');
	}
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
	const certificates = backup.certificates?.map(({ data, ...known }) => ({
		...known,
		bytes: fromBase64(data)
	}));
	const recordIds = new Set(backup.records.map(({ id }) => id));
	const sent = backup.sent
		?.filter(({ id }) => recordIds.has(id))
		.map(({ id, savedAt, files }) => ({
			id,
			value: {
				savedAt,
				files: files.map(({ type, name, data }) => ({ type, name, bytes: fromBase64(data) }))
			}
		}));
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
		put('settings', backup.companies, COMPANIES);
		put('settings', backup.exportedAt, BACKED_UP);
		put('profile', backup.profile, CURRENT);
		put('profile', backup.cvDetails, CV);
		put('profile', backup.photo, PHOTO);
		put(
			'profile',
			certificates?.map(({ bytes, ...known }) => ({ ...known, size: bytes.length })),
			CERTIFICATES
		);
		for (const { id, bytes } of certificates ?? []) put('profile', bytes, fileKey(id));
		for (const { id, value } of sent ?? []) put('profile', value, sentKey(id));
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
