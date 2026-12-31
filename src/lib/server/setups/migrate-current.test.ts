import { asc } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { init } from '../../../hooks.server.ts';
import { defaultSetup } from '../../setup/built-in/default.ts';
import { currentFormat, type Setup } from '../../setup/index.ts';
import { startSession } from '../auth/sessions.ts';
import { addAccount, Device } from '../auth/testing.ts';
import type { Db } from '../db/index.ts';
import { setupProposals, setupRevisions } from '../db/schema.ts';
import { createTestDb } from '../db/testing.ts';
import { approveProposal, rejectProposal, restoreRevision } from './decide.ts';
import { currentRevision, listProposals, proposeSetup, readProposal } from './index.ts';

let db: Db;

vi.mock('$app/env', () => ({ building: false, dev: true }));
vi.mock(import('../db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));
// The made-up formats: `made-up/1` calls the name `title`, and `made-up/2` calls it `label`.
vi.mock(import('../../setup/migrations.ts'), () => ({
	formatMigrations: [
		{ from: 'made-up/1', migrate: ({ title, ...rest }) => ({ ...rest, label: title }) },
		{ from: 'made-up/2', migrate: ({ label, ...rest }) => ({ ...rest, name: label }) }
	]
}));

const named = (name: string): Setup => ({ ...structuredClone(defaultSetup), name });

/** A setup in a format that the `Setup` type doesn't describe. */
function inFormat(schema: string, fields: Record<string, unknown>): Setup {
	const setup: Record<string, unknown> = structuredClone(defaultSetup);
	delete setup.name;
	return { ...setup, ...fields, schema } as unknown as Setup;
}

const older = (title: string) => inFormat('made-up/1', { title });
/** Migrates, but isn't valid afterwards, because a setup's name can't be empty. */
const invalidOnceMigrated = older('');
const unknownFormat = inFormat('ironaut/99', { name: 'From the future' });

/** Adds a person whose revisions are these setups, oldest first. */
async function addPerson(username: string, ...setups: Setup[]) {
	const { id } = await addAccount(db, username);
	const device = new Device();
	startSession(db, device.cookies, id);
	setups.forEach((setup, index) => {
		db.insert(setupRevisions)
			.values({ userId: id, revision: index + 1, setup })
			.run();
	});
	return { id, cookies: device.cookies };
}

/** Adds a waiting proposal, as an earlier version of Ironaut would have saved it. */
function addProposal(userId: number, baseRevision: number, setup: Setup): number {
	return db.insert(setupProposals).values({ userId, baseRevision, setup }).returning().get().id;
}

const revisions = () =>
	db
		.select()
		.from(setupRevisions)
		.orderBy(asc(setupRevisions.userId), asc(setupRevisions.revision))
		.all();

let logError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
	db = createTestDb();
	vi.spyOn(console, 'log').mockImplementation(() => {});
	logError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('when the app starts', () => {
	test("each person's older setup is saved in the current format as a new revision", async () => {
		const ann = await addPerson('Ann', older('First'), older('Second'));
		const bob = await addPerson('Bob', inFormat('made-up/2', { label: 'Only' }));
		const before = revisions();

		init();

		expect(currentRevision(db, ann.id)).toMatchObject({ revision: 3, setup: named('Second') });
		expect(currentRevision(db, bob.id)).toMatchObject({ revision: 2, setup: named('Only') });
		expect(revisions()).toHaveLength(before.length + 2);
		expect(revisions()).toEqual(expect.arrayContaining(before));
		expect(logError).not.toHaveBeenCalled();
	});

	test('starting again adds nothing', async () => {
		await addPerson('Ann', older('First'));
		init();
		const before = revisions();

		init();

		expect(revisions()).toEqual(before);
	});

	test('nothing is added for a current setup with older ones before it, or for no setup', async () => {
		await addPerson('Ann', older('First'), named('Second'));
		await addPerson('Bob');
		const before = revisions();

		init();

		expect(revisions()).toEqual(before);
	});

	test.each([
		['is in an unknown format', unknownFormat, 'schema: Unknown format "ironaut/99"'],
		['is invalid once migrated', invalidOnceMigrated, 'name: Must not be empty']
	])('a setup that %s is logged and left, and the rest go ahead', async (_, setup, reason) => {
		const ann = await addPerson('Ann', setup);
		const bob = await addPerson('Bob', older('Fine'));

		expect(() => init()).not.toThrow();

		expect(currentRevision(db, ann.id)).toMatchObject({ revision: 1, setup });
		expect(currentRevision(db, bob.id)).toMatchObject({ revision: 2, setup: named('Fine') });
		expect(logError).toHaveBeenCalledExactlyOnceWith(
			expect.stringContaining(`user ${ann.id}`),
			expect.objectContaining({ message: expect.stringContaining(reason) })
		);
	});

	test('a setup that is not even JSON is logged, and the app still starts', async () => {
		const ann = await addPerson('Ann', older('First'));
		const bob = await addPerson('Bob', older('Fine'));
		db.$client.prepare("UPDATE setup_revisions SET setup = '{' WHERE user_id = ?").run(ann.id);

		expect(() => init()).not.toThrow();

		expect(currentRevision(db, bob.id)).toMatchObject({ revision: 2, setup: named('Fine') });
		expect(logError).toHaveBeenCalledOnce();
	});
});

describe('restoring an older format', () => {
	test('migrates it first, and leaves the earlier revision as it was', async () => {
		const ann = await addPerson('Ann', older('First'), named('Second'));
		const before = revisions();

		expect(restoreRevision(db, ann.cookies, 1)).toMatchObject({
			current: { revision: 3, setup: named('First') }
		});
		expect(revisions().slice(0, 2)).toEqual(before);
	});

	test.each([
		['an unknown format', unknownFormat, 'schema'],
		['a setup that is invalid once migrated', invalidOnceMigrated, 'name']
	])('changes nothing for %s, and says why', async (_, setup, path) => {
		const ann = await addPerson('Ann', setup, named('Second'));
		const before = revisions();

		expect(restoreRevision(db, ann.cookies, 1)).toEqual({
			errors: [{ path, message: expect.any(String) }]
		});
		expect(revisions()).toEqual(before);
	});
});

describe('a waiting proposal in an older format', () => {
	test('is out of date once the setup is migrated, and can still be read and rejected', async () => {
		const ann = await addPerson('Ann', older('First'));
		const id = addProposal(ann.id, 1, older('Suggested'));

		init();

		expect(listProposals(db, ann.id)).toMatchObject([{ id, isOutOfDate: true }]);
		expect(readProposal(db, ann.id, id)).toMatchObject({
			isOutOfDate: true,
			changes: ['Setup name: "First" becomes "Suggested"']
		});
		expect(approveProposal(db, ann.cookies, id)).toMatchObject({ outOfDate: { revision: 2 } });
		expect(rejectProposal(db, ann.cookies, id)).toEqual({ rejected: true });
		expect(listProposals(db, ann.id)).toMatchObject([{ status: 'rejected', isOutOfDate: false }]);
	});

	test('is out of date even if the setup it would replace could not be migrated', async () => {
		const ann = await addPerson('Ann', invalidOnceMigrated);
		const id = addProposal(ann.id, 1, older('Suggested'));

		init();

		expect(listProposals(db, ann.id)).toMatchObject([{ id, isOutOfDate: true }]);
		expect(approveProposal(db, ann.cookies, id)).toMatchObject({ outOfDate: { revision: 1 } });
		expect(currentRevision(db, ann.id).revision).toBe(1);
	});
});

test('a setup that could not be migrated can be replaced by approving a new proposal', async () => {
	const ann = await addPerson('Ann', unknownFormat);
	init();

	const result = proposeSetup(db, ann.id, { setup: named('Fixed'), baseRevision: 1 });

	expect(result).toMatchObject({
		proposal: { isOutOfDate: false, changes: [expect.stringMatching(/^Replaces the whole setup/)] }
	});
	const { id } = (result as { proposal: { id: number } }).proposal;
	expect(approveProposal(db, ann.cookies, id)).toMatchObject({
		current: { revision: 2, setup: { schema: currentFormat, name: 'Fixed' } }
	});
});
