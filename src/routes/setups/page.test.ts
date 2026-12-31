import type { RequestEvent } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { startSession } from '#lib/server/auth/sessions.ts';
import { addAccount, Device } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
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

	expect(setup).toMatchObject({ name: 'Push, Pull, Legs', rotation: ['Push', 'Pull', 'Legs'] });
	expect(setup.days[0].exercises[0]).toEqual({
		name: 'Barbell Bench Press',
		target: '3 sets of 6 to 10 reps'
	});
	expect(waitingProposals).toEqual([]);
	expect(earlierRevisions).toEqual([]);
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

	await send('accept', { proposalId: String(id) });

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

test("shows a proposal's words as text, never as HTML", async () => {
	propose('<img src=x onerror=alert(1)>');

	const data = { ...(await pageData()), hasWaitingProposal: true, user: null };
	const { body } = render(Page, { props: { data, form: null, params: {} } as never });

	expect(body).toContain('&lt;img src=x');
	expect(body).not.toContain('<img');
});
