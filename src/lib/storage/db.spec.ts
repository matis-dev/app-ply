import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criteria, facts, jobs, photo, record, settings } from '../../../tests/samples.ts';

let db: typeof import('./db');

async function putRaw(store: string, value: unknown, key?: string) {
	const raw = await openDB('apply', 1);
	await raw.put(store, value, key);
	raw.close();
}

beforeEach(async () => {
	globalThis.indexedDB = new IDBFactory();
	vi.resetModules();
	db = await import('./db');
});
afterEach(() => vi.unstubAllGlobals());

describe('storage', () => {
	it('returns nothing before anything is saved', async () => {
		expect(await db.getSettings()).toBeUndefined();
		expect(await db.listRecords()).toEqual({ records: [], unreadable: 0 });
	});
	it('gives back what was saved in every store', async () => {
		const profile = { markdown: '## Skills', updatedAt: '2026-12-01T10:00:00.000Z' };
		const draft = { url: '', text: 'half a posting', running: true };
		await db.saveSettings(settings);
		await db.saveProfile(profile);
		await db.saveDraft(draft);
		await db.saveRecord(record);
		expect(await db.getSettings()).toEqual(settings);
		expect(await db.getProfile()).toEqual(profile);
		expect(await db.getDraft()).toEqual(draft);
		expect(await db.getRecord(record.id)).toEqual(record);
	});
	it('starts with My design until another template is chosen', async () => {
		expect(await db.getTemplate()).toBe('styled');
		await db.saveTemplate('swiss');
		expect(await db.getTemplate()).toBe('swiss');
	});
	it('looks up the company until that is turned off', async () => {
		expect(await db.getLookUpCompany()).toBe(true);
		await db.saveLookUpCompany(false);
		expect(await db.getLookUpCompany()).toBe(false);
		const { backup } = await db.exportAll();
		await db.saveLookUpCompany(true);
		await db.importAll(backup);
		expect(await db.getLookUpCompany()).toBe(false);
	});
	it('starts with one page until another CV length is chosen', async () => {
		expect(await db.getLength()).toBe('one');
		await db.saveLength('more');
		expect(await db.getLength()).toBe('more');
	});
	it('refuses to save a value that breaks its schema', async () => {
		await expect(db.saveRecord({ ...record, url: 'javascript:alert(1)' })).rejects.toThrow();
		expect((await db.listRecords()).records).toEqual([]);
	});
	it('lists the newest first and deletes one', async () => {
		const newer = {
			...record,
			id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
			createdAt: '2026-12-05T10:00:00.000Z'
		};
		await db.saveRecord(record);
		await db.saveRecord(newer);
		expect((await db.listRecords()).records.map(({ id }) => id)).toEqual([newer.id, record.id]);
		await db.deleteRecord(newer.id);
		expect((await db.listRecords()).records).toEqual([record]);
	});
	it('skips and counts a stored row that is damaged', async () => {
		await db.saveRecord(record);
		await putRaw('records', { id: 'broken', analysis: 'gone' });
		expect(await db.listRecords()).toEqual({ records: [record], unreadable: 1 });
	});
	it('a stored record carrying __proto__ keys is dropped and pollutes nothing', async () => {
		await db.listRecords();
		const hostile = JSON.parse(
			JSON.stringify(record).replace('{', '{"__proto__":{"polluted":true},')
		) as object;
		await putRaw('records', hostile);
		expect(await db.listRecords()).toEqual({ records: [], unreadable: 1 });
		expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
	});
	it('finds an earlier record by link, ignoring the #fragment', async () => {
		await db.saveRecord(record);
		await db.saveRecord({ ...record, id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0003', url: undefined });
		expect((await db.findRecordByUrl(`${record.url}#apply`))?.id).toBe(record.id);
		expect(await db.findRecordByUrl('https://jobs.example/other')).toBeUndefined();
	});
	it('tries to open the database again after a failure', async () => {
		const open = vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => {
			throw new Error('denied');
		});
		await expect(db.getSettings()).rejects.toThrow('denied');
		open.mockRestore();
		expect(await db.getSettings()).toBeUndefined();
	});
});

describe('the job search', () => {
	const list = {
		jobs: jobs.map((job) => ({ ...job, isNew: true })),
		missing: [],
		days: 28,
		searchedAt: '2026-12-21T09:00:00.000Z',
		language: 'any' as const
	};

	it('remembers criteria, the last list, and dismissed jobs', async () => {
		expect(await db.getJobCriteria()).toBeUndefined();
		expect(await db.getJobList()).toBeUndefined();
		expect(await db.getDismissedJobs()).toEqual([]);
		await db.saveJobCriteria(criteria);
		await db.saveJobList(list);
		await db.saveDismissedJobs([jobs[0].id]);
		expect(await db.getJobCriteria()).toEqual(criteria);
		expect(await db.getJobList()).toEqual(list);
		expect(await db.getDismissedJobs()).toEqual([jobs[0].id]);
	});
	it('compares with the profile until that is turned off', async () => {
		expect(await db.getCompareJobs()).toBe(true);
		await db.saveCompareJobs(false);
		expect(await db.getCompareJobs()).toBe(false);
	});
	it('forgets the oldest dismissed jobs first', async () => {
		await db.saveDismissedJobs(Array.from({ length: 5001 }, (_, index) => `jobicy-${index}`));
		const kept = await db.getDismissedJobs();
		expect([kept.length, kept[0], kept.at(-1)]).toEqual([5000, 'jobicy-1', 'jobicy-5000']);
	});
	it('refuses a list with a harmful link, and treats a damaged one as none', async () => {
		const [first] = list.jobs;
		const harmful = { ...list, jobs: [{ ...first, url: 'javascript:alert(1)' }] };
		await expect(db.saveJobList(harmful)).rejects.toThrow();
		await db.getJobList();
		await putRaw('drafts', harmful, 'jobs');
		expect(await db.getJobList()).toBeUndefined();
	});
	it('puts the choices into the backup, and leaves the list out', async () => {
		await db.saveJobCriteria(criteria);
		await db.saveCompareJobs(false);
		await db.saveDismissedJobs([jobs[0].id]);
		await db.saveJobList(list);
		const { backup } = await db.exportAll();
		expect(JSON.stringify(backup)).not.toContain(jobs[1].id);
		await db.saveJobCriteria({ ...criteria, titles: ['Baker'] });
		await db.importAll(backup);
		expect(await db.getJobCriteria()).toEqual(criteria);
		expect(await db.getCompareJobs()).toBe(false);
		expect(await db.getDismissedJobs()).toEqual([jobs[0].id]);
		expect(await db.getJobList()).toBeUndefined();
	});
});

describe('backup reminder', () => {
	const DAY = 24 * 60 * 60_000;
	const later = (days: number) => Date.now() + days * DAY;

	it('stays quiet while there is nothing to save', async () => {
		expect(await db.isBackupDue()).toBe(false);
		await db.saveDraft({ url: '', text: 'x', running: false });
		expect(await db.isBackupDue()).toBe(false);
	});
	it.each([
		['a record', () => db.saveRecord(record)],
		['a photo', () => db.savePhoto(photo)],
		['a removed photo', () => db.deletePhoto()],
		['a default length', () => db.saveLength('more')]
	])('asks for the first backup after saving %s', async (_name, change) => {
		await change();
		expect(await db.isBackupDue()).toBe(true);
	});
	it('comes back only when something changed and seven days have passed', async () => {
		await db.saveRecord(record);
		const before = new Date();
		await db.noteBackup(before.toISOString());
		expect(await db.isBackupDue(later(30))).toBe(false);
		await new Promise((resolve) => setTimeout(resolve, 2));
		await db.updateRecord(record.id, { status: 'considering' });
		expect(await db.isBackupDue(before.getTime() + 7 * DAY)).toBe(false);
		expect(await db.isBackupDue(before.getTime() + 7 * DAY + 1)).toBe(true);
	});
	it('does not count a search with the same criteria as a change', async () => {
		await db.saveJobCriteria(criteria);
		await db.noteBackup(new Date().toISOString());
		await new Promise((resolve) => setTimeout(resolve, 2));
		await db.saveJobCriteria({ ...criteria });
		expect(await db.isBackupDue(later(30))).toBe(false);
		await db.saveJobCriteria({ ...criteria, radius: 50 });
		expect(await db.isBackupDue(later(30))).toBe(true);
	});
	it('tells a watcher about every change to the answer, until it stops', async () => {
		const changed = vi.fn();
		const stop = db.watchBackup(changed);
		await db.saveDraft({ url: '', text: 'x', running: false });
		expect(changed).not.toHaveBeenCalled();
		await db.saveRecord(record);
		await db.noteBackup(new Date().toISOString());
		await db.importAll((await db.exportAll()).backup);
		expect(changed).toHaveBeenCalledTimes(3);
		stop();
		await db.deleteRecord(record.id);
		expect(changed).toHaveBeenCalledTimes(3);
	});
	it('counts a restored file as the last backup', async () => {
		await db.saveRecord(record);
		await db.importAll((await db.exportAll()).backup);
		expect(await db.isBackupDue(later(30))).toBe(false);
	});
});

describe('partial changes', () => {
	it('changes one part of a record and keeps the rest', async () => {
		await db.saveRecord(record);
		const change = { status: 'applied', appliedAt: '2026-12-20' } as const;
		expect(await db.updateRecord(record.id, change)).toEqual({ ...record, ...change });
		await db.updateRecord(record.id, { status: 'considering', appliedAt: undefined });
		expect((await db.getRecord(record.id))?.status).toBe('considering');
	});
	it('does not bring back a deleted record', async () => {
		expect(await db.updateRecord(record.id, { status: 'considering' })).toBeUndefined();
		expect((await db.listRecords()).records).toEqual([]);
	});
	it('removes the photo', async () => {
		await db.savePhoto(photo);
		expect(await db.getPhoto()).toBe(photo);
		await db.deletePhoto();
		expect(await db.getPhoto()).toBeUndefined();
	});
});

describe('backup', () => {
	const profile = { markdown: '## Skills', updatedAt: '2026-12-01T10:00:00.000Z' };
	const cvDetails = { facts, updatedAt: '2026-12-02T10:00:00.000Z' };
	const asFile = (value: unknown) => new Blob([JSON.stringify(value)]);
	async function fill() {
		await db.saveSettings(settings);
		await db.saveLookUpCompany(false);
		await db.saveProfile(profile);
		await db.saveCvDetails(cvDetails);
		await db.savePhoto(photo);
		await db.saveTemplate('brief');
		await db.saveLength('more');
		await db.saveDraft({ url: '', text: 'draft', running: false });
		await db.saveRecord(record);
	}

	it('brings everything back in an empty browser', async () => {
		await fill();
		const { backup, unreadable } = await db.exportAll();
		expect(backup.app).toBe('app-ply');
		expect(unreadable).toBe(0);
		const file = asFile(backup);

		globalThis.indexedDB = new IDBFactory();
		vi.resetModules();
		db = await import('./db');
		const read = await db.readBackup(file);
		if (!read.ok) throw new Error(read.code);
		await db.importAll(read.data);
		expect((await db.exportAll()).backup).toEqual({
			...backup,
			exportedAt: expect.any(String) as string
		});
		expect(await db.getLookUpCompany()).toBe(false);
		expect(await db.getCvDetails()).toEqual(cvDetails);
		expect(await db.getTemplate()).toBe('brief');
		expect(await db.getLength()).toBe('more');
	});
	it('replaces what was there, and copes with an empty backup and legacy app name', async () => {
		await fill();
		const exportedAt = '2026-12-21T10:00:00.000Z';
		const legacy = await db.readBackup(
			asFile({ app: 'apply', version: 1, exportedAt, records: [] })
		);
		if (!legacy.ok) throw new Error(legacy.code);
		await db.importAll(legacy.data);
		expect(await db.getProfile()).toBeUndefined();
		expect((await db.listRecords()).records).toEqual([]);
	});
	it('refuses a file that is not a complete backup', async () => {
		await fill();
		const { backup } = await db.exportAll();
		const bad = [
			new Blob(['not json']),
			asFile({ ...backup, app: 'other' }),
			asFile({ ...backup, version: 2 }),
			asFile({ ...backup, records: [record, { id: 'broken' }] }),
			asFile({ ...backup, records: [{ ...record, url: 'javascript:alert(1)' }] }),
			asFile({ ...backup, photo: 'https://example.com/me.png' }),
			asFile({ ...backup, length: 'two' }),
			{ size: db.BACKUP_MAX + 1 } as Blob
		];
		for (const file of bad)
			expect(await db.readBackup(file)).toEqual({ ok: false, code: 'backup-invalid' });
	});
	it('leaves everything as it was when a write fails halfway', async () => {
		await fill();
		const { backup } = await db.exportAll();
		const unstorable = { ...record, id: () => {} } as unknown as typeof record;
		await expect(db.importAll({ ...backup, records: [unstorable] })).rejects.toThrow();
		expect((await db.exportAll()).backup.records).toEqual([record]);
		expect(await db.getProfile()).toEqual(profile);
	});
});
