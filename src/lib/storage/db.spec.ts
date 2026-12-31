import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	company,
	companyJob,
	criteria,
	facts,
	jobs,
	photo,
	questions,
	record,
	settings
} from '../../../tests/samples.ts';
import { replaceAnalysis } from '../analyse';
import { newDocuments } from '../documents/edit';
import { addOutcome } from '../outcomes';
import { changeQuestion } from '../questions';
import {
	CERTIFICATES_MAX,
	CERTIFICATES_MAX_BYTES,
	COMPANIES_MAX,
	NOTES_MAX,
	PDF_MAX_BYTES
} from '../schemas';

let db: typeof import('./db');

const certificate = (name: string, bytes = new Uint8Array([37, 0, 255])) => ({
	name,
	pages: 2,
	bytes
});

async function putRaw(store: string, value: unknown, key?: string) {
	const raw = await openDB('apply', 1);
	await raw.put(store, value, key);
	raw.close();
}

/** Lets `act` interfere whenever something is written. Returns how to stop. */
function onPut(act: (key: string | undefined, transaction: IDBTransaction) => void) {
	type Put = (this: IDBObjectStore, value: unknown, key?: string) => IDBRequest<IDBValidKey>;
	const original = Reflect.get(IDBObjectStore.prototype, 'put') as Put;
	const interfere: Put = function (value, key) {
		const request = original.call(this, value, key);
		act(key, this.transaction);
		return request;
	};
	const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(interfere as never);
	return () => put.mockRestore();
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
	it('finds an earlier record by link, ignoring the #fragment and tracking parameters', async () => {
		const greenhouse = {
			...record,
			id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
			url: 'https://boards.example/jobs?gh_jid=1'
		};
		await db.saveRecord(record);
		await db.saveRecord(greenhouse);
		await db.saveRecord({ ...record, id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0003', url: undefined });
		expect((await db.findRecordByUrl(`${record.url}#apply`))?.id).toBe(record.id);
		expect((await db.findRecordByUrl(`${record.url}?utm_source=api#apply`))?.id).toBe(record.id);
		expect((await db.findRecordByUrl('https://boards.example/jobs?gh_jid=1&gh_src=x'))?.id).toBe(
			greenhouse.id
		);
		expect(await db.findRecordByUrl('https://boards.example/jobs?gh_jid=2')).toBeUndefined();
		expect(await db.findRecordByUrl('https://jobs.example/other')).toBeUndefined();
		expect(await db.findRecordByUrl('https://')).toBeUndefined();
		const known = await db.getKnownJobs();
		expect(known.byLink.size).toBe(2);
		expect(known.byName.size).toBe(1);
		expect(known.byName.get('senior frontend engineer\nnordlicht software')?.id).toBe(record.id);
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

describe('followed companies', () => {
	const deepl = { system: 'ashby' as const, slug: 'DeepL', name: 'DeepL' };

	it('follows, ignores a duplicate in other capitals, and stops following', async () => {
		expect(await db.getCompanies()).toEqual([]);
		expect(await db.followCompany(company)).toEqual([company]);
		expect(await db.followCompany({ ...company, slug: 'N8N', name: 'N8N' })).toEqual([company]);
		expect(await db.followCompany(deepl)).toEqual([company, deepl]);
		expect(await db.unfollowCompany({ system: 'ashby', slug: 'N8N' })).toEqual([deepl]);
		expect(await db.unfollowCompany({ system: 'ashby', slug: 'gone' })).toEqual([deepl]);
		expect(await db.getCompanies()).toEqual([deepl]);
	});
	it('keeps both when two companies are followed at the same time', async () => {
		await Promise.all([db.followCompany(company), db.followCompany(deepl)]);
		expect((await db.getCompanies()).map(({ slug }) => slug).sort()).toEqual(['DeepL', 'n8n']);
	});
	it('stops at the limit, and treats a damaged list as empty', async () => {
		for (let index = 0; index < COMPANIES_MAX; index++)
			await db.followCompany({ system: 'ashby', slug: `co-${index}`, name: `Co ${index}` });
		expect(await db.getCompanies()).toHaveLength(COMPANIES_MAX);
		expect(await db.followCompany({ system: 'ashby', slug: 'extra', name: 'Extra' })).toHaveLength(
			COMPANIES_MAX
		);

		await putRaw('settings', 'damaged', 'companies');
		expect(await db.getCompanies()).toEqual([]);
		expect(await db.followCompany(company)).toEqual([company]);
	});
	it('keeps a followed job in the stored list with followed metadata', async () => {
		const stored = {
			jobs: [{ ...companyJob, isNew: true }],
			missing: [],
			followed: { missing: ['DeepL'], leftOut: 3 },
			days: 28,
			searchedAt: '2026-12-21T09:00:00.000Z',
			language: 'any' as const
		};
		await db.saveJobList(stored);
		expect(await db.getJobList()).toEqual(stored);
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
		['a default length', () => db.saveLength('more')],
		['a certificate', () => db.addCertificate(certificate('Zeugnis'))]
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
		expect(await db.updateRecord(record.id, () => ({ status: 'considering' }))).toBeUndefined();
		expect((await db.listRecords()).records).toEqual([]);
	});
	it('keeps both entries when two functional updates run at the same time', async () => {
		const applied = { ...record, status: 'applied' as const, appliedAt: '2026-12-21' };
		await db.saveRecord(applied);
		const first = { type: 'interview' as const, date: '2027-01-10' };
		const second = { type: 'rejected' as const, date: '2026-12-21' };
		await Promise.all([
			db.updateRecord(applied.id, (stored) => ({ outcomes: addOutcome(stored.outcomes, first) })),
			db.updateRecord(applied.id, (stored) => ({ outcomes: addOutcome(stored.outcomes, second) }))
		]);
		expect((await db.getRecord(applied.id))?.outcomes).toEqual([first, second]);
	});
	it('keeps both documents and notes when two updates run at the same time', async () => {
		await db.saveRecord(record);
		const documents = newDocuments(record.analysis);
		const notes = 'Spoke with Anna.\n<b>Follow up Friday</b>';
		await Promise.all([
			db.updateRecord(record.id, { documents }),
			db.updateRecord(record.id, { notes })
		]);
		expect(await db.getRecord(record.id)).toEqual({ ...record, documents, notes });
	});
	it('keeps both a replaced analysis and a note when saved at the same time, and keeps list order', async () => {
		const newer = {
			...record,
			id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
			createdAt: '2026-12-05T10:00:00.000Z'
		};
		await db.saveRecord(record);
		await db.saveRecord(newer);
		const nextAnalysis = {
			...record.analysis,
			verdict: { recommendation: 'skip' as const, note: 'New verdict.' }
		};
		const notes = 'Spoke with Anna while re-analysing.';
		await Promise.all([
			db.updateRecord(record.id, (stored) =>
				replaceAnalysis(stored, {
					analysis: nextAnalysis,
					analysedAt: '2026-12-27T10:00:00.000Z'
				})
			),
			db.updateRecord(record.id, { notes })
		]);
		const updated = await db.getRecord(record.id);
		expect(updated?.analysis).toEqual(nextAnalysis);
		expect(updated?.research).toBeUndefined();
		expect(updated?.analysedAt).toBe('2026-12-27T10:00:00.000Z');
		expect(updated?.previousAnalysis).toEqual({
			analysis: record.analysis,
			research: record.research
		});
		expect(updated?.notes).toBe(notes);
		expect((await db.listRecords()).records.map(({ id }) => id)).toEqual([newer.id, record.id]);
	});
	it('keeps notes for two questions and a new analysis when all are saved at the same time', async () => {
		await db.saveRecord({ ...record, questions: { pasted: '', list: questions, running: false } });
		const [first, second, third] = questions;
		await Promise.all([
			db.updateRecord(record.id, (stored) => changeQuestion(stored, first.id, { details: 'A' })),
			db.updateRecord(record.id, (stored) => changeQuestion(stored, second.id, { details: 'B' })),
			db.updateRecord(record.id, (stored) =>
				replaceAnalysis(stored, {
					analysis: record.analysis,
					analysedAt: '2026-12-27T10:00:00.000Z'
				})
			)
		]);
		const updated = await db.getRecord(record.id);
		expect(updated?.questions?.list).toEqual([
			{ ...first, details: 'A' },
			{ ...second, details: 'B' },
			third
		]);
		expect(updated?.analysedAt).toBe('2026-12-27T10:00:00.000Z');
	});
	it('writes nothing and leaves backup state alone when a function returns nothing', async () => {
		await db.saveRecord(record);
		await db.noteBackup(new Date().toISOString());
		await new Promise((resolve) => setTimeout(resolve, 2));
		expect(await db.updateRecord(record.id, () => undefined)).toBeUndefined();
		expect(await db.getRecord(record.id)).toEqual(record);
		expect(await db.isBackupDue(Date.now() + 8 * 24 * 60 * 60_000)).toBe(false);
	});
	it('removes the photo', async () => {
		await db.savePhoto(photo);
		expect(await db.getPhoto()).toBe(photo);
		await db.deletePhoto();
		expect(await db.getPhoto()).toBeUndefined();
	});
});

describe('certificates', () => {
	const names = async () => (await db.getCertificates()).map(({ name }) => name);
	const idOf = async (name: string) =>
		(await db.getCertificates()).find((known) => known.name === name)!.id;
	const stored = async () => {
		const raw = await openDB('apply', 1);
		const keys = (await raw.getAllKeys('profile')).filter(
			(key) => typeof key === 'string' && key.startsWith('cert')
		);
		raw.close();
		return keys.length;
	};

	it('adds to the end of the list, and gives the files in its order', async () => {
		expect(await db.getCertificates()).toEqual([]);
		await db.addCertificate(certificate('a', new Uint8Array([1])));
		const added = await db.addCertificate(certificate('b', new Uint8Array([2, 3])));
		const list = await db.getCertificates();
		expect(added).toEqual({ ok: true, data: list });
		expect(list).toEqual([
			{ id: expect.any(String) as string, name: 'a', pages: 2, size: 1 },
			{ id: expect.any(String) as string, name: 'b', pages: 2, size: 2 }
		]);
		const [a, b] = list;
		expect(await db.getCertificateFiles([b.id, a.id])).toEqual([
			new Uint8Array([1]),
			new Uint8Array([2, 3])
		]);
		expect(await db.getCertificateFiles([b.id])).toEqual([new Uint8Array([2, 3])]);
		expect(await db.getCertificateFiles([])).toEqual([]);
	});
	it('moves one place up or down, and not past the ends', async () => {
		for (const name of ['a', 'b', 'c']) await db.addCertificate(certificate(name));
		const moved = await db.moveCertificate(await idOf('c'), -1);
		expect(moved).toEqual(await db.getCertificates());
		expect(await names()).toEqual(['a', 'c', 'b']);
		await db.moveCertificate(await idOf('a'), 1);
		expect(await names()).toEqual(['c', 'a', 'b']);
		expect(await db.moveCertificate(await idOf('c'), -1)).toHaveLength(3);
		await db.moveCertificate(await idOf('b'), 1);
		await db.moveCertificate('gone', 1);
		expect(await names()).toEqual(['c', 'a', 'b']);
	});
	it('removes the file too, and changes no application', async () => {
		await db.addCertificate(certificate('a'));
		await db.addCertificate(certificate('b'));
		const id = await idOf('a');
		const documents = { ...newDocuments(record.analysis), certificates: [id] };
		const sent = { ...record, documents };
		await db.saveRecord(sent);
		expect(await db.removeCertificate(id)).toEqual(await db.getCertificates());
		expect(await names()).toEqual(['b']);
		expect(await stored()).toBe(2);
		expect(await db.getRecord(record.id)).toEqual(sent);
	});
	it('gives no files when one of them is gone', async () => {
		await db.addCertificate(certificate('a'));
		await db.addCertificate(certificate('b'));
		const ids = [await idOf('a'), await idOf('b')];
		await db.removeCertificate(ids[0]);
		expect(await db.getCertificateFiles(ids)).toBeUndefined();
		await putRaw('profile', 'damaged', `certificate-${ids[1]}`);
		expect(await db.getCertificateFiles([ids[1]])).toBeUndefined();
	});
	it('refuses more than fits, and keeps what is there', async () => {
		const full = { ok: false, code: 'certificates-full' };
		const third = new Uint8Array(PDF_MAX_BYTES);
		for (const name of ['a', 'b', 'c']) await db.addCertificate(certificate(name, third));
		expect(3 * PDF_MAX_BYTES).toBe(CERTIFICATES_MAX_BYTES);
		expect(await db.addCertificate(certificate('d', new Uint8Array(1)))).toEqual(full);
		expect(await names()).toEqual(['a', 'b', 'c']);
		for (const name of ['a', 'b', 'c']) await db.removeCertificate(await idOf(name));

		for (let count = 0; count < CERTIFICATES_MAX; count++)
			expect((await db.addCertificate(certificate(`${count}`))).ok).toBe(true);
		expect(await db.addCertificate(certificate('one more'))).toEqual(full);
		expect(await stored()).toBe(CERTIFICATES_MAX + 1);
	});
	it.each(['certificate-', 'certificates', 'changed'])(
		'changes nothing when the disk is full while writing %s',
		async (key) => {
			await db.addCertificate(certificate('a'));
			await db.savePhoto(photo);
			await db.saveRecord(record);
			const stop = onPut((name) => {
				if (name?.startsWith(key)) throw new DOMException('full', 'QuotaExceededError');
			});
			await expect(db.addCertificate(certificate('b'))).rejects.toThrow('full');
			stop();
			expect(await names()).toEqual(['a']);
			expect(await stored()).toBe(2);
			expect(await db.getPhoto()).toBe(photo);
			expect((await db.listRecords()).records).toEqual([record]);
			expect((await db.addCertificate(certificate('b'))).ok).toBe(true);
		}
	);
	it('changes nothing when the browser ends the transaction itself', async () => {
		await db.addCertificate(certificate('a'));
		const stop = onPut((name, transaction) => {
			if (name === 'certificates') transaction.abort();
		});
		await expect(db.addCertificate(certificate('b'))).rejects.toThrow();
		stop();
		expect(await names()).toEqual(['a']);
		expect(await stored()).toBe(2);
	});
	it('keeps both when two are added at the same time', async () => {
		await Promise.all(['a', 'b'].map((name) => db.addCertificate(certificate(name))));
		expect((await names()).sort()).toEqual(['a', 'b']);
	});
});

describe('sent files', () => {
	const applied = {
		...record,
		status: 'applied' as const,
		appliedAt: '2026-12-21',
		outcomes: [
			{ type: 'interview' as const, date: '2027-01-10' },
			{ type: 'rejected' as const, date: '2026-12-21' }
		]
	};
	const other = {
		...applied,
		id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002'
	};
	const letterFile = {
		type: 'letter' as const,
		name: 'Alex-Mueller_Cover-letter_Nordlicht.pdf',
		bytes: new Uint8Array([37, 80, 68, 70, 1])
	};
	const cvFile = {
		type: 'cv' as const,
		name: 'Alex-Mueller_CV_Nordlicht.pdf',
		bytes: new Uint8Array([37, 80, 68, 70, 2])
	};

	it('saves and reads back the same bytes, replaces on retry, and marks a backup as due', async () => {
		await db.saveRecord(applied);
		await db.noteBackup(new Date().toISOString());
		await new Promise((resolve) => setTimeout(resolve, 2));

		const saved = await db.saveSent(applied.id, [letterFile, cvFile]);
		expect(saved).toEqual({ savedAt: expect.any(String) as string, files: [letterFile, cvFile] });
		expect(await db.getSent(applied.id)).toEqual(saved);
		expect(await db.isBackupDue(Date.now() + 8 * 24 * 60 * 60_000)).toBe(true);

		const replaced = { ...letterFile, bytes: new Uint8Array([9, 8, 7]) };
		await db.saveSent(applied.id, [replaced]);
		expect((await db.getSent(applied.id))?.files).toEqual([replaced]);
	});
	it('stores nothing when the application is not marked as applied or was deleted', async () => {
		await db.saveRecord(record);
		await db.noteBackup(new Date().toISOString());
		expect(await db.saveSent(record.id, [letterFile])).toBeUndefined();
		expect(await db.getSent(record.id)).toBeUndefined();

		expect(await db.saveSent(other.id, [letterFile])).toBeUndefined();
		expect(await db.getSent(other.id)).toBeUndefined();
		expect(await db.isBackupDue(Date.now() + 8 * 24 * 60 * 60_000)).toBe(false);
	});
	it('undoApplied deletes follow-up day, outcomes, and files and keeps the texts and notes, and ignores a deleted application', async () => {
		const documents = newDocuments(record.analysis);
		const notes = 'Recruiter: Anna\nSecond round next week';
		const asked = { pasted: '', list: questions, running: false };
		const withFollowUp = {
			...applied,
			documents,
			questions: asked,
			notes,
			followUpOn: '2027-01-10',
			outcomes: [{ type: 'interview' as const, date: '2027-01-10' }]
		};
		await db.saveRecord(withFollowUp);
		await db.saveSent(applied.id, [letterFile]);

		const undone = await db.undoApplied(applied.id);
		const kept = { ...record, documents, questions: asked, notes };
		expect(undone).toEqual(kept);
		expect(await db.getRecord(applied.id)).toEqual(kept);
		expect(await db.getSent(applied.id)).toBeUndefined();
		expect(await db.undoApplied(other.id)).toBeUndefined();

		const cleared = { ...applied, followUpOn: null };
		await db.saveRecord(cleared);
		expect(await db.undoApplied(applied.id)).toEqual(record);
		expect((await db.getRecord(applied.id))?.followUpOn).toBeUndefined();

		const reanalysed = {
			...applied,
			analysedAt: '2026-12-27T10:00:00.000Z',
			previousAnalysis: { analysis: record.analysis, research: record.research },
			analysing: true
		};
		await db.saveRecord(reanalysed);
		const undoneReanalysed = await db.undoApplied(applied.id);
		expect(undoneReanalysed).toEqual({
			...record,
			analysedAt: '2026-12-27T10:00:00.000Z',
			previousAnalysis: { analysis: record.analysis, research: record.research },
			analysing: true
		});
	});
	it('deleteRecord removes the application and its files while keeping another application', async () => {
		await db.saveRecord(applied);
		await db.saveRecord(other);
		await db.saveSent(applied.id, [letterFile]);
		await db.saveSent(other.id, [cvFile]);

		await db.deleteRecord(applied.id);
		expect(await db.getRecord(applied.id)).toBeUndefined();
		expect(await db.getSent(applied.id)).toBeUndefined();
		expect((await db.getSent(other.id))?.files).toEqual([cvFile]);
	});
	it.each(['sent-', 'changed'])(
		'changes nothing when the disk is full while writing %s',
		async (key) => {
			const profile = { markdown: '## Skills', updatedAt: '2026-12-01T10:00:00.000Z' };
			await db.saveProfile(profile);
			await db.savePhoto(photo);
			await db.addCertificate(certificate('a'));
			await db.saveRecord(applied);
			const stop = onPut((name) => {
				if (name?.startsWith(key)) throw new DOMException('full', 'QuotaExceededError');
			});
			await expect(db.saveSent(applied.id, [letterFile])).rejects.toThrow('full');
			stop();
			expect(await db.getSent(applied.id)).toBeUndefined();
			expect(await db.getRecord(applied.id)).toEqual(applied);
			expect(await db.getProfile()).toEqual(profile);
			expect(await db.getPhoto()).toBe(photo);
			expect((await db.getCertificates()).map(({ name }) => name)).toEqual(['a']);
		}
	);
	it('keeps the applied status, outcomes, and files when undoing fails halfway', async () => {
		const withOutcomes = {
			...applied,
			outcomes: [{ type: 'interview' as const, date: '2027-01-10' }]
		};
		await db.saveRecord(withOutcomes);
		await db.saveSent(applied.id, [letterFile]);
		const stop = onPut((name) => {
			if (name === 'changed') throw new DOMException('full', 'QuotaExceededError');
		});
		await expect(db.undoApplied(applied.id)).rejects.toThrow('full');
		stop();
		expect(await db.getRecord(applied.id)).toEqual(withOutcomes);
		expect((await db.getSent(applied.id))?.files).toEqual([letterFile]);
	});
});

describe('backup', () => {
	const profile = { markdown: '## Skills', updatedAt: '2026-12-01T10:00:00.000Z' };
	const cvDetails = { facts, updatedAt: '2026-12-02T10:00:00.000Z' };
	const applied = {
		...record,
		status: 'applied' as const,
		appliedAt: '2026-12-21',
		analysedAt: '2026-12-27T10:00:00.000Z',
		previousAnalysis: { analysis: record.analysis, research: record.research },
		analysing: true,
		notes: 'Phone screen with Anna\n<b>Keep as text</b>',
		questions: {
			pasted: 'One more question?',
			list: [
				{
					...questions[0],
					details: 'They wanted a pop-up.\n<b>Keep as text</b>',
					answer: { current: 'New', previous: 'Old', request: 'Shorter' }
				}
			],
			running: false
		},
		outcomes: [
			{ type: 'interview' as const, date: '2027-01-10' },
			{ type: 'rejected' as const, date: '2026-12-21' }
		]
	};
	const sentLetter = {
		type: 'letter' as const,
		name: 'Alex-Mueller_Cover-letter_Nordlicht.pdf',
		bytes: new Uint8Array([37, 80, 68, 70, 45])
	};
	const personio = { system: 'personio' as const, slug: 'personio', name: 'Personio' };
	const asFile = (value: unknown) => new Blob([JSON.stringify(value)]);
	async function fill() {
		await db.saveSettings(settings);
		await db.saveLookUpCompany(false);
		await db.followCompany(company);
		await db.followCompany(personio);
		await db.saveProfile(profile);
		await db.saveCvDetails(cvDetails);
		await db.savePhoto(photo);
		await db.addCertificate(certificate('Zeugnis'));
		await db.saveTemplate('brief');
		await db.saveLength('more');
		await db.saveDraft({ url: '', text: 'draft', running: false });
		await db.saveRecord(applied);
		await db.saveSent(applied.id, [sentLetter]);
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
		expect(await db.getCompanies()).toEqual([company, personio]);
		expect(await db.getCvDetails()).toEqual(cvDetails);
		expect(await db.getTemplate()).toBe('brief');
		expect(await db.getLength()).toBe('more');
		const list = await db.getCertificates();
		expect(list).toEqual([{ id: list[0].id, name: 'Zeugnis', pages: 2, size: 3 }]);
		expect(await db.getCertificateFiles([list[0].id])).toEqual([new Uint8Array([37, 0, 255])]);
		expect((await db.getSent(applied.id))?.files).toEqual([sentLetter]);
		expect((await db.getRecord(applied.id))?.notes).toBe(applied.notes);
		expect((await db.getRecord(applied.id))?.questions).toEqual(applied.questions);
		expect((await db.getRecord(applied.id))?.analysedAt).toBe(applied.analysedAt);
		expect((await db.getRecord(applied.id))?.previousAnalysis).toEqual(applied.previousAnalysis);
		expect((await db.getRecord(applied.id))?.analysing).toBe(true);
	});
	it('counts a certificate or sent entry that is damaged, and omits the field when empty', async () => {
		await fill();
		const [{ id }] = await db.getCertificates();
		await putRaw('profile', 'damaged', `certificate-${id}`);
		await putRaw('profile', 'damaged', `sent-${applied.id}`);
		const { backup, unreadable } = await db.exportAll();
		expect(unreadable).toBe(2);
		expect(JSON.stringify(backup)).not.toContain('certificates');
		expect(JSON.stringify(backup)).not.toContain('"sent"');
	});
	it('brings back a changed and a cleared follow-up day, and still restores backup-slice-2.json', async () => {
		const changed = {
			...record,
			status: 'applied' as const,
			appliedAt: '2026-12-21',
			followUpOn: '2027-01-10'
		};
		const cleared = {
			...record,
			id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0002',
			createdAt: '2026-12-02T10:00:00.000Z',
			status: 'applied' as const,
			appliedAt: '2026-12-21',
			followUpOn: null
		};
		await db.saveRecord(changed);
		await db.saveRecord(cleared);
		const { backup } = await db.exportAll();
		const file = asFile(backup);

		globalThis.indexedDB = new IDBFactory();
		vi.resetModules();
		db = await import('./db');
		const read = await db.readBackup(file);
		if (!read.ok) throw new Error(read.code);
		await db.importAll(read.data);
		expect((await db.getRecord(changed.id))?.followUpOn).toBe('2027-01-10');
		expect((await db.getRecord(cleared.id))?.followUpOn).toBeNull();

		const slice2 = new Blob([readFileSync('tests/backup-slice-2.json')]);
		const old = await db.readBackup(slice2);
		if (!old.ok) throw new Error(old.code);
		await db.importAll(old.data);
		expect((await db.listRecords()).records).toHaveLength(2);
		expect(await db.getCompanies()).toEqual([]);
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
		expect(await db.getCertificates()).toEqual([]);
		expect(await db.getSent(applied.id)).toBeUndefined();
		expect((await db.listRecords()).records).toEqual([]);
	});
	it('leaves out sent files whose application is not in the backup', async () => {
		await fill();
		const { backup } = await db.exportAll();
		const orphan = { ...backup.sent![0], id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0099' };
		await db.importAll({ ...backup, sent: [...backup.sent!, orphan] });
		expect((await db.getSent(applied.id))?.files).toEqual([sentLetter]);
		expect(await db.getSent(orphan.id)).toBeUndefined();
		const raw = await openDB('apply', 1);
		expect(await raw.get('profile', `sent-${orphan.id}`)).toBeUndefined();
		raw.close();
	});
	it('packs a backup up to the limit and refuses one above it or too long to build', async () => {
		await fill();
		const { backup } = await db.exportAll();
		const full = db.toBackupFile(backup);
		expect(full.ok).toBe(true);
		const size = full.ok ? full.data.size : 0;
		expect(db.toBackupFile(backup, size).ok).toBe(true);
		expect(db.toBackupFile(backup, size - 1)).toEqual({ ok: false, code: 'backup-too-large' });
		const stringify = vi.spyOn(JSON, 'stringify').mockImplementationOnce(() => {
			throw new RangeError('Invalid string length');
		});
		expect(db.toBackupFile(backup)).toEqual({ ok: false, code: 'backup-too-large' });
		stringify.mockRestore();
	});
	it('refuses a file that is not a complete backup', async () => {
		await fill();
		const { backup } = await db.exportAll();
		const [known] = backup.certificates!;
		const [knownSent] = backup.sent!;
		const [knownFile] = knownSent.files;
		const withCertificates = (...certificates: object[]) => asFile({ ...backup, certificates });
		const withSent = (...sent: object[]) => asFile({ ...backup, sent });
		expect((await db.readBackup(withCertificates(known))).ok).toBe(true);
		expect((await db.readBackup(withSent(knownSent))).ok).toBe(true);
		const bad = [
			withCertificates({ ...known, id: '../photo' }),
			withCertificates({ ...known, data: '<script>' }),
			withCertificates({ ...known, data: '' }),
			withCertificates({ ...known, data: 'A'.repeat(4 * Math.ceil(PDF_MAX_BYTES / 3) + 4) }),
			withCertificates(known, known),
			withCertificates(
				...Array.from({ length: CERTIFICATES_MAX + 1 }, () => ({
					...known,
					id: crypto.randomUUID()
				}))
			),
			withSent({ ...knownSent, id: '../photo' }),
			withSent({ ...knownSent, files: [{ ...knownFile, name: '../letter.pdf' }] }),
			withSent({ ...knownSent, files: [{ ...knownFile, name: 'dir/letter.pdf' }] }),
			withSent({ ...knownSent, files: [{ ...knownFile, name: 'letter.html' }] }),
			withSent({ ...knownSent, files: [{ ...knownFile, name: '.pdf' }] }),
			withSent({ ...knownSent, files: [{ ...knownFile, data: '<script>' }] }),
			withSent({ ...knownSent, files: [{ ...knownFile, data: '' }] }),
			withSent({
				...knownSent,
				files: [{ ...knownFile, data: 'A'.repeat(4 * Math.ceil(PDF_MAX_BYTES / 3)) }]
			}),
			withSent({ ...knownSent, files: [knownFile, knownFile] }),
			withSent(knownSent, knownSent),
			new Blob(['not json']),
			asFile({ ...backup, app: 'other' }),
			asFile({ ...backup, version: 2 }),
			asFile({ ...backup, records: [record, { id: 'broken' }] }),
			asFile({ ...backup, records: [{ ...record, url: 'javascript:alert(1)' }] }),
			asFile({
				...backup,
				records: [{ ...record, outcomes: [{ type: 'interview', date: '2026-12-21' }] }]
			}),
			asFile({
				...backup,
				records: [{ ...applied, outcomes: [{ type: 'hired', date: '2026-12-21' }] }]
			}),
			asFile({
				...backup,
				records: [{ ...record, notes: 'x'.repeat(NOTES_MAX + 1) }]
			}),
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
		expect((await db.exportAll()).backup.records).toEqual([applied]);
		expect((await db.exportAll()).backup.certificates).toEqual(backup.certificates);
		expect((await db.getSent(applied.id))?.files).toEqual([sentLetter]);
		expect(await db.getProfile()).toEqual(profile);
	});
});
