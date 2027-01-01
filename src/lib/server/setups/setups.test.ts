import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { defaultSetup } from '../../setup/built-in/default.ts';
import { validateSetup, type Setup } from '../../setup/index.ts';
import { startSession } from '../auth/sessions.ts';
import { addAccount, Device } from '../auth/testing.ts';
import type { Db } from '../db/index.ts';
import { sessions, setupProposals, setupRevisions, users } from '../db/schema.ts';
import { createTestDb } from '../db/testing.ts';
import { createCustomExercise, userExerciseIds } from '../exercises/index.ts';
import { approveProposal, rejectProposal, restoreRevision } from './decide.ts';
import {
	currentRevision,
	listProposals,
	listRevisions,
	proposeSetup,
	readProposal,
	readRevision
} from './index.ts';

interface Person {
	id: number;
	/** Signed in. */
	device: Device;
}

let db: Db;
let ann: Person;
let bob: Person;

beforeEach(async () => {
	db = createTestDb();
	ann = await addPerson('Ann');
	bob = await addPerson('Bob');
});

async function addPerson(username: string): Promise<Person> {
	const { id } = await addAccount(db, username);
	const device = new Device();
	startSession(db, device.cookies, id);
	return { id, device };
}

const named = (name: string): Setup => ({ ...structuredClone(defaultSetup), name });

/** Proposes a valid setup against the person's current revision, and returns the proposal. */
function propose(person: Person, name = 'Changed') {
	const baseRevision = currentRevision(db, person.id).revision;
	const result = proposeSetup(db, person.id, { setup: named(name), baseRevision });
	if (!('proposal' in result)) throw new Error('The test proposal was refused');
	return result.proposal;
}

/** Gives the person a new current revision. */
function change(person: Person, name: string) {
	const result = approveProposal(db, person.device.cookies, propose(person, name).id);
	if (!('current' in result)) throw new Error('The test proposal was not approved');
	return result.current;
}

/** Everything stored about setups, to check that nothing changed. */
const stored = () => ({
	revisions: db.select().from(setupRevisions).all(),
	proposals: db.select().from(setupProposals).all()
});

describe('the first revision', () => {
	test.each([
		['reading the setup', () => currentRevision(db, ann.id)],
		['listing revisions', () => listRevisions(db, ann.id)],
		['reading a revision', () => readRevision(db, ann.id, 1)],
		['proposing', () => proposeSetup(db, ann.id, { setup: named('New'), baseRevision: 1 })]
	])('%s stores the default setup', (_, use) => {
		expect(stored().revisions).toEqual([]);

		use();
		use();

		expect(stored().revisions).toEqual([
			{ userId: ann.id, revision: 1, setup: defaultSetup, createdAt: expect.any(Date) }
		]);
	});

	test('simultaneous first requests store only one', async () => {
		const reads = Array.from({ length: 5 }, async () => currentRevision(db, ann.id));

		expect(new Set((await Promise.all(reads)).map(({ revision }) => revision))).toEqual(
			new Set([1])
		);
		expect(stored().revisions).toHaveLength(1);
	});

	test('a request that loses the race returns the row that won', () => {
		// Stores the row between this request's read and its insert, as another process could.
		const insert = db.insert.bind(db);
		db.insert = ((table: typeof setupRevisions) => {
			db.insert = insert;
			insert(setupRevisions)
				.values({ userId: ann.id, revision: 1, setup: named('Won') })
				.run();
			return insert(table);
		}) as typeof db.insert;

		expect(currentRevision(db, ann.id).setup.name).toBe('Won');
		expect(stored().revisions).toHaveLength(1);
	});
});

describe('proposing', () => {
	test('saves a valid setup as waiting, and leaves the current one alone', () => {
		const proposal = propose(ann);

		expect(proposal).toEqual({
			id: expect.any(Number),
			status: 'waiting',
			baseRevision: 1,
			createdAt: expect.any(Date),
			decidedAt: null,
			isOutOfDate: false,
			setup: named('Changed'),
			exercisesToAdd: [],
			changes: ['Setup name: "Push, Pull, Legs" becomes "Changed"']
		});
		expect(readProposal(db, ann.id, proposal.id)).toEqual(proposal);
		expect(currentRevision(db, ann.id)).toMatchObject({ revision: 1, setup: defaultSetup });
	});

	test('adds a proposal each time when there is no request ID', () => {
		const ids = [propose(ann), propose(ann), propose(ann)].map(({ id }) => id);

		expect(new Set(ids).size).toBe(3);
		expect(stored().proposals.map(({ requestId }) => requestId)).toEqual([null, null, null]);
	});

	test.each([1, 3])('refuses revision %i when 2 is current, even if invalid', (baseRevision) => {
		const current = change(ann, 'Second');
		const before = stored();

		for (const setup of [named('Late'), { broken: true }]) {
			expect(proposeSetup(db, ann.id, { setup, baseRevision })).toEqual({ outOfDate: current });
		}
		expect(stored()).toEqual(before);
	});

	test("refuses an invalid setup with the validator's errors", () => {
		const setup = named('');
		const validation = validateSetup(setup, userExerciseIds(db, ann.id));

		const result = proposeSetup(db, ann.id, { setup, baseRevision: 1 });

		expect(validation.ok).toBe(false);
		expect(result).toEqual({ errors: 'errors' in validation && validation.errors });
		expect(stored().proposals).toEqual([]);
	});

	test("accepts the person's own custom exercises and nobody else's", () => {
		const added = createCustomExercise(db, ann.id, {
			requestId: 'request-1',
			name: 'Zercher Carry',
			equipment: 'barbell',
			mainMuscles: ['abs']
		});
		if (!('exercise' in added)) throw new Error('The test exercise was refused');
		const setup = structuredClone(defaultSetup);
		setup.programme.days.push.exercises.push({
			exercise: added.exercise.id,
			sets: 2,
			repRange: [5, 5],
			progression: 'double'
		});

		expect(proposeSetup(db, ann.id, { setup, baseRevision: 1 })).toMatchObject({
			proposal: {
				changes: ['Zercher Carry: added to "Push", 2 sets, 5 reps, progression "double"']
			}
		});
		expect(proposeSetup(db, bob.id, { setup, baseRevision: 1 })).toMatchObject({
			errors: [{ path: 'programme.days.push.exercises[5].exercise' }]
		});
	});
});

describe('approving', () => {
	test('makes the proposal the next revision', () => {
		const { id } = propose(ann);

		const result = approveProposal(db, ann.device.cookies, id);

		const current = currentRevision(db, ann.id);
		expect(current).toMatchObject({ revision: 2, setup: named('Changed') });
		expect(result).toEqual({ current });
		expect(readRevision(db, ann.id, 1)?.setup).toEqual(defaultSetup);
		expect(readProposal(db, ann.id, id)).toMatchObject({
			status: 'approved',
			decidedAt: expect.any(Date),
			changes: ['Setup name: "Push, Pull, Legs" becomes "Changed"']
		});
	});

	test('is refused once the setup has moved on, and can still be rejected', () => {
		const { id } = propose(ann);
		const current = change(ann, 'Second');
		const before = stored();

		expect(readProposal(db, ann.id, id)).toMatchObject({ isOutOfDate: true });
		expect(approveProposal(db, ann.device.cookies, id)).toEqual({ outOfDate: current });
		expect(stored()).toEqual(before);
		expect(rejectProposal(db, ann.device.cookies, id)).toEqual({ rejected: true });
	});

	test('changes nothing if the revision cannot be added', () => {
		const { id } = propose(ann);
		db.$client.exec(`CREATE TRIGGER full BEFORE INSERT ON setup_revisions
			BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
		const before = stored();

		expect(() => approveProposal(db, ann.device.cookies, id)).toThrow();

		expect(stored()).toEqual(before);
	});
});

test('rejecting leaves the setup unchanged', () => {
	const { id } = propose(ann);
	const { revisions } = stored();

	expect(rejectProposal(db, ann.device.cookies, id)).toEqual({ rejected: true });

	expect(stored().revisions).toEqual(revisions);
	expect(readProposal(db, ann.id, id)).toMatchObject({
		status: 'rejected',
		decidedAt: expect.any(Date)
	});
});

test.each([
	['approved', approveProposal],
	['rejected', rejectProposal]
])("an %s proposal can't be decided again", (status, decide) => {
	const { id } = propose(ann);
	decide(db, ann.device.cookies, id);
	const before = stored();

	expect(approveProposal(db, ann.device.cookies, id)).toEqual({ alreadyDecided: status });
	expect(rejectProposal(db, ann.device.cookies, id)).toEqual({ alreadyDecided: status });
	expect(stored()).toEqual(before);
});

describe('restoring', () => {
	test('adds the earlier setup as a new revision, and keeps the others', () => {
		change(ann, 'Second');
		const { revisions } = stored();

		const result = restoreRevision(db, ann.device.cookies, 1);

		expect(result).toMatchObject({ current: { revision: 3, setup: defaultSetup } });
		expect(stored().revisions).toEqual([...revisions, expect.objectContaining({ revision: 3 })]);
		expect(listRevisions(db, ann.id).map(({ revision }) => revision)).toEqual([3, 2, 1]);
	});

	test('adds nothing for the current revision', () => {
		change(ann, 'Second');
		const before = stored();

		expect(restoreRevision(db, ann.device.cookies, 2)).toEqual({ alreadyCurrent: true });
		expect(stored()).toEqual(before);
	});
});

describe.each([
	['approveProposal', (device: Device) => approveProposal(db, device.cookies, 2)],
	['rejectProposal', (device: Device) => rejectProposal(db, device.cookies, 2)],
	['restoreRevision', (device: Device) => restoreRevision(db, device.cookies, 1)]
])('%s', (_, decideForAnn) => {
	beforeEach(() => {
		change(ann, 'Second');
		expect(propose(ann, 'Third').id).toBe(2);
		currentRevision(db, bob.id);
	});

	test('does nothing when signed out, or once the session has ended', () => {
		const before = stored();

		expect(decideForAnn(new Device())).toEqual({ notSignedIn: true });
		db.update(sessions)
			.set({ lastUsedAt: new Date(0) })
			.run();
		expect(decideForAnn(ann.device)).toEqual({ notSignedIn: true });

		expect(stored()).toEqual(before);
	});

	test('works for its owner', () => {
		const before = stored();

		decideForAnn(ann.device);

		expect(stored()).not.toEqual(before);
	});
});

test.each([
	['approveProposal', approveProposal],
	['rejectProposal', rejectProposal],
	['restoreRevision', restoreRevision]
])("%s does nothing to someone else's", (_, decide) => {
	change(ann, 'Second');
	propose(ann, 'Third');
	currentRevision(db, bob.id);
	const before = stored();

	// Proposal 2 and revision 2 are both Ann's. Bob has only revision 1.
	expect(decide(db, bob.device.cookies, 2)).toEqual({ notFound: true });
	expect(stored()).toEqual(before);
});

test('nobody can read someone else’s revisions or proposals', () => {
	change(ann, 'Second');

	expect(readRevision(db, bob.id, 2)).toBeUndefined();
	expect(readProposal(db, bob.id, 1)).toBeUndefined();
	expect(listProposals(db, bob.id)).toEqual([]);
	expect(listRevisions(db, bob.id)).toHaveLength(1);
});

test('deleting a person deletes their revisions and proposals, and nobody else’s', () => {
	change(ann, 'Second');
	change(bob, 'Second');

	db.delete(users).where(eq(users.id, ann.id)).run();

	const { revisions, proposals } = stored();
	expect(revisions.map(({ userId }) => userId)).toEqual([bob.id, bob.id]);
	expect(proposals.map(({ userId }) => userId)).toEqual([bob.id]);
});
