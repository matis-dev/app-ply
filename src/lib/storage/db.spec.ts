import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { record, settings } from '../../../tests/samples.ts';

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
	it('reports whether the browser agreed to keep the data', async () => {
		vi.stubGlobal('navigator', { storage: { persist: () => Promise.resolve(true) } });
		expect(await db.requestPersistence()).toBe(true);
		vi.stubGlobal('navigator', {});
		expect(await db.requestPersistence()).toBe(false);
	});
});
