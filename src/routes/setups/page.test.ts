import type { RequestEvent } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { startSession } from '#lib/server/auth/sessions.ts';
import { addAccount, Device } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { setupProposals, setupRevisions } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { listEquipment } from '#lib/server/equipment/index.ts';
import { addSession, addSet } from '#lib/server/history/index.ts';
import * as previews from '#lib/server/preview/index.ts';
import { currentRevision, proposeSetup } from '#lib/server/setups/index.ts';
import { defaultSetup } from '#lib/setup/built-in/default.ts';
import type { Setup } from '#lib/setup/index.ts';
import { load as loadLayout } from '../+layout.server.ts';
import { actions, load } from './+page.server.ts';
import Page from './+page.svelte';

let db: Db;
let userId: number;
let device: Device;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

// A made-up older format, which calls the setup's name `title`.
vi.mock(import('#lib/setup/migrations.ts'), () => ({
	formatMigrations: [
		{ from: 'made-up/1', migrate: ({ title, ...rest }) => ({ ...rest, name: title }) }
	]
}));

beforeEach(async () => {
	db = createTestDb();
	userId = (await addAccount(db)).id;
	device = new Device();
	startSession(db, device.cookies, userId);
});

/** The default setup under another name, with more sets of bench press. */
function changedSetup(name: string): Setup {
	const setup = structuredClone(defaultSetup);
	setup.name = name;
	setup.programme.days.push.exercises[0].sets = 5;
	return setup;
}

function propose(name: string) {
	const baseRevision = currentRevision(db, userId).revision;
	const result = proposeSetup(db, userId, { setup: changedSetup(name), baseRevision });
	if (!('proposal' in result)) throw new Error('The test proposal was refused');
	return result.proposal.id;
}

const send = (action: keyof typeof actions, fields: Record<string, string>) =>
	actions[action](device.event('/setups', fields) as never);

async function pageData() {
	const event = { locals: { user: { id: userId } } } as unknown as RequestEvent;
	return (await load(event as never)) as Exclude<Awaited<ReturnType<typeof load>>, void>;
}

async function hasWaitingMark() {
	const event = { locals: { user: { id: userId } }, url: new URL('http://localhost/') };
	return (await loadLayout(event as never))!;
}

const currentName = () => currentRevision(db, userId).setup.name;

test('shows the active setup with exercise names, sets and rep ranges', async () => {
	const { setup, waitingProposals, earlierRevisions } = await pageData();

	if (!setup) throw new Error("The setup couldn't be read");
	expect(setup).toMatchObject({ name: 'Push, Pull, Legs', rotation: ['Push', 'Pull', 'Legs'] });
	expect(setup.days[0].exercises[0]).toEqual({
		name: 'Barbell Bench Press',
		target: '3 sets of 6 to 10 reps'
	});
	expect(waitingProposals).toEqual([]);
	expect(earlierRevisions).toEqual([]);
});

test('links to Workouts and Settings under its title, with no button back', async () => {
	const loaded = await pageData();
	const data = { ...loaded, hasWaitingProposal: false };
	const { body } = render(Page, { props: { data, form: null, params: {} } as never });

	const [title, workouts, settings, setupName] = [
		'>Setup</h1>',
		'href="/workouts"',
		'href="/settings"',
		loaded.setup!.name
	].map((part) => body.indexOf(part));
	expect(title).toBeGreaterThan(-1);
	expect(workouts).toBeGreaterThan(title);
	expect(settings).toBeGreaterThan(workouts);
	expect(setupName).toBeGreaterThan(settings);
	expect(body).not.toContain('aria-label="Back to');
});

test("shows an exercise's superset, rest and note after its sets and reps", async () => {
	const setup = structuredClone(defaultSetup);
	const [bench, shoulderPress, inclineBench] = setup.programme.days.push.exercises;
	Object.assign(bench, { superset: 'a', restSeconds: 0, note: 'Seat height {5}' });
	Object.assign(shoulderPress, { superset: 'a', restSeconds: [60, 60, 120] });
	saveRevisions(setup);

	const shown = (await pageData()).setup!.days[0].exercises;

	expect(shown[0].target).toBe(
		'3 sets of 6 to 10 reps, in a superset with Dumbbell Shoulder Press, rest of 0 seconds after every set, note: "Seat height {5}"'
	);
	expect(shown[1].target).toContain(
		', in a superset with Barbell Bench Press, rest of 60, 60 and 120 seconds after each set in turn'
	);
	expect(shown[2].target).toBe(
		`3 sets of ${inclineBench.repRange[0]} to ${inclineBench.repRange[1]} reps`
	);
});

test('offers to export the active setup', async () => {
	const body = renderPage(await pageData());

	expect(body).toContain('action="/api/v1/setups/active/export"');
	expect(body).toContain('Export setup');
});

test('accepting makes a proposal live, and restoring can be undone', async () => {
	const id = propose('Heavier');

	expect((await pageData()).waitingProposals).toMatchObject([
		{ id, isOutOfDate: false, changes: expect.arrayContaining([expect.any(String)]) }
	]);
	expect((await pageData()).waitingProposals[0].changes).toContain(
		'Barbell Bench Press: 3 sets becomes 5 sets'
	);
	expect(await hasWaitingMark()).toEqual({ hasWaitingProposal: true });

	const accepted = await send('accept', { proposalId: String(id) });

	// The revision that the message's Undo restores.
	expect(accepted).toMatchObject({ undoRevision: 1 });
	expect(currentName()).toBe('Heavier');
	expect(await hasWaitingMark()).toEqual({ hasWaitingProposal: false });

	await send('restore', { revision: '1' });

	expect(currentName()).toBe('Push, Pull, Legs');
	expect((await pageData()).earlierRevisions).toMatchObject([
		{ revision: 2, name: 'Heavier' },
		{ revision: 1, name: 'Push, Pull, Legs', changes: null }
	]);

	await send('restore', { revision: '2' });

	expect(currentName()).toBe('Heavier');
});

test('rejecting changes nothing', async () => {
	const id = propose('Heavier');

	await send('reject', { proposalId: String(id) });

	expect(currentRevision(db, userId)).toMatchObject({ revision: 1, setup: defaultSetup });
	expect((await pageData()).waitingProposals).toEqual([]);
});

test('says when the setup has changed since a proposal, and leaves it as it is', async () => {
	const older = propose('Older');
	await send('accept', { proposalId: String(propose('Newer')) });

	expect((await pageData()).waitingProposals).toMatchObject([{ id: older, isOutOfDate: true }]);
	expect(await send('accept', { proposalId: String(older) })).toMatchObject({
		status: 409,
		data: { problem: expect.stringContaining('has changed since this was proposed') }
	});
	expect(currentName()).toBe('Newer');
});

test.each([
	['accept', { proposalId: '99' }],
	['reject', { proposalId: 'one' }],
	['restore', { revision: '99' }]
] as const)('%s says when there is no such thing', async (action, fields) => {
	expect(await send(action, fields)).toMatchObject({ status: 404 });
});

/** A setup as an earlier version of Ironaut saved it. */
function olderSetup(title: string): Setup {
	const setup: Record<string, unknown> = structuredClone(defaultSetup);
	delete setup.name;
	return { ...setup, title, schema: 'made-up/1' } as unknown as Setup;
}

/** Has no migration, so it can't be read. */
const unreadableSetup = { schema: 'made-up/unknown' } as unknown as Setup;

/** Saves these as the person's revisions, oldest first. */
function saveRevisions(...setups: Setup[]) {
	saveRevisionsFrom(1, ...setups);
}

/** Numbers the revisions from `first`, which is above 1 after the person clears their data. */
function saveRevisionsFrom(first: number, ...setups: Setup[]) {
	const rows = setups.map((setup, index) => ({ userId, revision: first + index, setup }));
	db.insert(setupRevisions).values(rows).run();
}

function renderPage(data: Awaited<ReturnType<typeof pageData>>) {
	const pageProps = { data: { ...data, hasWaitingProposal: true, user: null }, form: null };
	return render(Page, { props: { ...pageProps, params: {} } as never }).body;
}

test('opens when the only revision is numbered above 1', async () => {
	saveRevisionsFrom(4, changedSetup('Only'));

	const data = await pageData();

	expect(data.setup).toMatchObject({ name: 'Only' });
	expect(data.earlierRevisions).toEqual([]);
});

test('compares nothing with the earliest revision when it is numbered above 1', async () => {
	saveRevisionsFrom(4, defaultSetup, changedSetup('Second'), changedSetup('Third'));

	const data = await pageData();

	expect(data.earlierRevisions).toMatchObject([
		{
			revision: 5,
			changes: expect.arrayContaining(['Barbell Bench Press: 3 sets becomes 5 sets'])
		},
		{ revision: 4, changes: null }
	]);
	expect(renderPage(data)).toContain('Your first setup.');
});

test('describes and restores a setup saved in an older format', async () => {
	saveRevisions(olderSetup('First'), changedSetup('Second'), changedSetup('Third'));

	expect((await pageData()).earlierRevisions).toMatchObject([
		{
			name: 'Second',
			changes: expect.arrayContaining(['Barbell Bench Press: 3 sets becomes 5 sets'])
		},
		{ name: 'First', changes: null }
	]);

	await send('restore', { revision: '1' });

	expect(currentName()).toBe('First');
});

test("says when an earlier setup can't be read or restored, and changes nothing", async () => {
	saveRevisions(defaultSetup, unreadableSetup, changedSetup('Third'));

	const data = await pageData();
	expect(data.earlierRevisions[0]).toMatchObject({
		name: null,
		changes: [expect.stringContaining("Replaces the whole setup. The changes can't be listed")]
	});
	expect(renderPage(data)).toContain("can't be listed");
	expect(await send('restore', { revision: '2' })).toMatchObject({
		status: 409,
		data: { problem: expect.stringContaining("couldn't be restored") }
	});
	expect(currentRevision(db, userId)).toMatchObject({ revision: 3 });
});

test("the page still opens when the current setup can't be read", async () => {
	saveRevisions(defaultSetup, unreadableSetup);

	const body = renderPage(await pageData());

	expect(body).toContain("Your setup can't be shown");
	expect(body).not.toContain('Export setup');
});

test("says that a proposal replaces a setup that can't be read", async () => {
	saveRevisions(defaultSetup, unreadableSetup);
	db.insert(setupProposals)
		.values({ userId, baseRevision: 2, setup: changedSetup('Readable') })
		.run();

	const data = await pageData();

	const unlisted = expect.stringContaining(
		"Replaces the whole setup. The changes can't be listed, because"
	);
	expect(data.waitingProposals).toMatchObject([{ isOutOfDate: false, changes: [unlisted] }]);
	expect(data.earlierRevisions).toMatchObject([{ changes: null }]);
	expect(renderPage(data)).toContain('Replaces the whole setup.');
});

test("a proposal in an older format can't be accepted", async () => {
	const { revision: baseRevision } = currentRevision(db, userId);
	const { id } = db
		.insert(setupProposals)
		.values({ userId, baseRevision, setup: olderSetup('Older') })
		.returning()
		.get();

	const data = await pageData();
	expect(data.waitingProposals).toMatchObject([{ id, isOutOfDate: true }]);
	expect(renderPage(data)).not.toContain('?/accept');
	expect(await send('accept', { proposalId: String(id) })).toMatchObject({ status: 409 });
	expect(currentRevision(db, userId)).toMatchObject({ revision: 1 });
});

test("shows a proposal's words as text, never as HTML", async () => {
	propose('<img src=x onerror=alert(1)>');

	const body = renderPage(await pageData());

	expect(body).toContain('&lt;img src=x');
	expect(body).not.toContain('<img');
});

/** Proposes the default setup after `edit` has changed it. */
function proposeEdited(edit: (setup: Setup) => void) {
	const setup = structuredClone(defaultSetup);
	edit(setup);
	const { revision: baseRevision } = currentRevision(db, userId);
	const result = proposeSetup(db, userId, { setup, baseRevision });
	if (!('proposal' in result)) throw new Error('The test proposal was refused');
	return result.proposal.id;
}

const firstPreview = async () => (await pageData()).waitingProposals[0].preview;

/** A push day of three sets of bench press on a day of December 2026. */
function logBench(day: number, fullReps: number) {
	const date = `2026-12-0${day}`;
	const startedAt = `${date}T10:00:00.000Z`;
	const sessionId = `session-${day}`;
	addSession(db, userId, { id: sessionId, date, startedAt, setupDay: 'push' });
	const equipment = listEquipment(db, userId).find(({ type }) => type === 'barbell')!.id;
	for (const number of [1, 2, 3]) {
		addSet(db, userId, {
			id: `set-${day}-${number}`,
			sessionId,
			exercise: 'barbell-bench-press',
			equipment,
			position: 1,
			weightKg: 80,
			fullReps,
			partialReps: 0,
			restPauseReps: 0,
			isWarmup: false,
			reachedFailure: false,
			setupRevision: 1,
			completedAt: startedAt
		});
	}
}

test('a change to the rules shows the replay, with built-in exercises named', async () => {
	logBench(1, 10);
	logBench(8, 6);
	proposeEdited((setup) => {
		setup.programme.days.push.exercises[0].repRange = [6, 12];
	});

	expect(await firstPreview()).toMatchObject({ screen: null });
	const body = renderPage(await pageData());
	expect(body).toContain('What it would have done');
	expect(body).toContain('Barbell Bench Press on 8 Dec 2026: this would have');
	expect(body).not.toContain('barbell-bench-press on');
	expect(body).not.toContain('Workout screen</h3>');
});

test('a change to the workout screen shows both layouts, out of reach', async () => {
	proposeEdited((setup) => {
		setup.screens.workout = setup.screens.workout.filter(
			({ component }) => component !== 'up-next'
		);
	});

	expect(await firstPreview()).toMatchObject({ replay: null });
	const body = renderPage(await pageData());
	expect(body.match(/class="picture[^"]*" inert="" aria-hidden="true"/g)).toHaveLength(2);
	// Only the current layout still shows the next exercise.
	expect(body.match(/Up next/g)).toHaveLength(1);
	expect(body).not.toContain('What it would have done');
});

test("a change to the cue's message shows both layouts", async () => {
	proposeEdited((setup) => {
		setup.voice.beforeSet = 'Brace first.';
	});

	expect(await firstPreview()).toMatchObject({ replay: null });
	const pictures = renderPage(await pageData())
		.split('class="picture')
		.slice(1);
	expect(pictures).toHaveLength(2);
	expect(pictures[0]).toContain('Finish with a rep or two still in you.');
	expect(pictures[1]).toContain('Brace first.');
});

test("a change to the cue's message shows no preview when the screen has no cue", async () => {
	const withoutCue = structuredClone(defaultSetup);
	withoutCue.screens.workout = withoutCue.screens.workout.filter(
		({ component }) => component !== 'cue'
	);
	saveRevisions(withoutCue);
	proposeEdited((setup) => {
		setup.screens.workout = withoutCue.screens.workout;
		setup.voice.beforeSet = 'Brace first.';
	});

	expect(await firstPreview()).toEqual({ replay: null, screen: null });
});

test('a change to neither shows no preview', async () => {
	proposeEdited((setup) => {
		setup.name = 'Renamed';
		setup.programme.days.push.name = 'Chest';
	});

	expect(await firstPreview()).toEqual({ replay: null, screen: null });
});

test.each<[string, (setup: Setup) => void, string]>([
	[
		'a note',
		(setup) => {
			setup.programme.days.push.exercises[0].note = 'Seat height 5';
		},
		'Seat height 5'
	],
	[
		'a rest time',
		(setup) => {
			setup.programme.days.push.exercises[0].restSeconds = 90;
		},
		'rest of 90 seconds'
	],
	[
		'a superset',
		(setup) => {
			const [bench, shoulderPress] = setup.programme.days.push.exercises;
			bench.superset = 'a';
			shoulderPress.superset = 'a';
		},
		'superset'
	]
])('a change to only %s is listed, without a replay', async (_, edit, listed) => {
	logBench(1, 10);
	const replay = vi.spyOn(previews, 'replayProposal');
	proposeEdited(edit);

	const data = await pageData();

	expect(data.waitingProposals[0].preview).toEqual({ replay: null, screen: null });
	expect(data.waitingProposals[0].changes).toContainEqual(expect.stringContaining(listed));
	expect(replay).not.toHaveBeenCalled();
	const body = renderPage(data);
	expect(body).toContain(listed);
	expect(body).not.toContain('What it would have done');
	replay.mockRestore();
});

test.each<[string, (setup: Setup) => void]>([
	[
		'the exercises',
		(setup) => {
			setup.programme.days.push.exercises.pop();
		}
	],
	[
		"the exercises' order",
		(setup) => {
			setup.programme.days.push.exercises.reverse();
		}
	],
	[
		'the sets',
		(setup) => {
			setup.programme.days.push.exercises[0].sets = 5;
		}
	],
	[
		'the progression rules',
		(setup) => {
			const { progression } = setup.programme.days.push.exercises[0];
			setup.progression[progression].at(-1)!.then.aimReps = 'range.min';
		}
	]
])('a change to %s shows the replay', async (_, edit) => {
	proposeEdited(edit);

	expect(renderPage(await pageData())).toContain('What it would have done');
});

test('says when the replay fails, and the change can still be accepted', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const replay = vi.spyOn(previews, 'replayProposal').mockImplementation(() => {
		throw new Error('Broken replay');
	});
	const id = proposeEdited((setup) => {
		setup.name = 'Heavier';
		setup.programme.days.push.exercises[0].sets = 5;
	});

	const body = renderPage(await pageData());

	expect(body).toContain("The preview couldn't be worked out");
	expect(body).toContain('?/accept');
	expect(body).toContain('?/reject');
	await send('accept', { proposalId: String(id) });
	expect(currentName()).toBe('Heavier');
	replay.mockRestore();
});
