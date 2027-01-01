import type { RequestEvent } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { startSession } from '#lib/server/auth/sessions.ts';
import { addAccount, Device } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { customExercises, setupProposals } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { updateCustomExercise } from '#lib/server/exercises/index.ts';
import { defaultSetup } from '#lib/setup/index.ts';
import { POST } from '../api/v1/setups/import/+server.ts';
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

/** A file whose names and messages are all HTML. */
function hostileFile() {
	const id = 'custom-0123456789abcdef';
	const setup = structuredClone(defaultSetup);
	setup.name = '<img src=x onerror=alert(1)>';
	setup.programme.days.pull.name = '<script>alert(2)</script>';
	setup.programme.days.pull.exercises[0].exercise = id;
	setup.voice.beforeSet = '<iframe src=//evil></iframe>';
	const exercise = {
		id,
		name: '<svg onload=alert(3)>',
		equipment: 'cable',
		mainMuscles: ['lats'],
		secondaryMuscles: []
	};
	return JSON.stringify({ format: 'ironaut-export/1', setup, exercises: [exercise] });
}

function upload(file: File | string) {
	const form = new FormData();
	form.set('file', file);
	const request = new Request('http://localhost/setups', { method: 'POST', body: form });
	return actions.import({ request, locals: { user: { id: userId } } } as never);
}

const chosenFile = (content: string) => new File([content], 'setup.json');

async function renderPage(form: unknown = null) {
	const event = { locals: { user: { id: userId } } } as unknown as RequestEvent;
	const data = await load(event as never);
	const props = { data: { ...data, hasWaitingProposal: true, user: null }, form, params: {} };
	return render(Page, { props: props as never }).body;
}

test('choosing a file goes to the summary of its proposal', async () => {
	await expect(upload(chosenFile(hostileFile()))).rejects.toMatchObject({
		status: 303,
		location: '/setups#proposal-1'
	});

	const body = await renderPage();
	expect(body).toContain('id="proposal-1"');
	expect(body).toContain('Custom exercises it would add');
	expect(body).toContain('cable. Works lats');
	expect(body).toContain('enctype="multipart/form-data"');
});

test("shows everything from the file as text, never as HTML, before and after it's accepted", async () => {
	await expect(upload(chosenFile(hostileFile()))).rejects.toMatchObject({ status: 303 });

	const waiting = await renderPage();
	await actions.accept(device.event('/setups', { proposalId: '1' }) as never);
	const accepted = await renderPage();

	for (const body of [waiting, accepted]) {
		expect(body).toContain('&lt;img src=x');
		expect(body).toContain('&lt;svg onload');
		expect(body).toContain('&lt;script>');
		for (const tag of ['<img', '<svg onload', '<script', '<iframe']) {
			expect(body).not.toContain(tag);
		}
	}
	// The cue's message is drawn in the preview of the workout screen.
	expect(waiting).toContain('&lt;iframe');
});

test('says before accepting that a renamed exercise would be swapped', async () => {
	const file = hostileFile();
	const [exercise] = JSON.parse(file).exercises;
	db.insert(customExercises)
		.values({ ...exercise, userId, requestId: 'own' })
		.run();
	await expect(upload(chosenFile(file))).rejects.toMatchObject({ status: 303 });
	updateCustomExercise(db, userId, exercise.id, { name: 'Renamed' });

	const body = await renderPage();

	expect(body).toContain('in place of your exercise "Renamed"');
	expect(body).not.toContain('Nothing would change');
});

test.each([
	['no file', new File([], ''), 400],
	['text in place of a file', 'hello', 400],
	['a file that is too large', chosenFile('x'.repeat(1_000_001)), 413],
	['a file that is not JSON', chosenFile('hello'), 400]
])('says what is wrong with %s', async (_, file, status) => {
	expect(await upload(file)).toMatchObject({ status, data: { problem: expect.any(String) } });
	expect(db.select().from(setupProposals).all()).toEqual([]);
});

test('lists each mistake in the file', async () => {
	const file = JSON.stringify({ format: 'ironaut-export/1', setup: defaultSetup, extra: 1 });

	const reply = (await upload(chosenFile(file))) as { data: unknown };

	expect(await renderPage(reply.data)).toContain('extra: Unknown field');
});

async function post(body: BodyInit, contentType = 'application/json', user = true) {
	const request = new Request('http://localhost/api/v1/setups/import', {
		method: 'POST',
		headers: { 'content-type': contentType },
		body,
		duplex: 'half'
	} as RequestInit);
	const locals = { user: user ? { id: userId } : null };
	const response = await POST({ request, locals } as never);
	return { status: response.status, body: await response.json() };
}

test('the API returns the proposal, and adds nothing yet', async () => {
	expect(await post(hostileFile())).toMatchObject({
		status: 201,
		body: { id: 1, status: 'waiting', exercisesToAdd: [{ name: '<svg onload=alert(3)>' }] }
	});
	expect(db.select().from(customExercises).all()).toEqual([]);
});

test.each([
	['{', 400, { field: 'body' }],
	[JSON.stringify({ format: 'ironaut-export/9' }), 422, { errors: [] }],
	['x'.repeat(1_000_001), 413, { errors: [] }]
])('the API refuses an unusable file (%#)', async (body, status, reply) => {
	expect(await post(body)).toMatchObject({ status, body: reply });
});

test('the API needs JSON and a signed-in person', async () => {
	expect((await post(hostileFile(), 'text/plain')).status).toBe(415);
	expect((await post(hostileFile(), 'application/json', false)).status).toBe(401);
});

test('the API stops reading a body once it is too large', async () => {
	let chunksSent = 0;
	const endless = new ReadableStream({
		pull(controller) {
			chunksSent++;
			controller.enqueue(new Uint8Array(100_000));
		}
	});

	expect((await post(endless)).status).toBe(413);
	expect(chunksSent).toBeLessThan(20);
});

test("the API says the file is too large when the server's own limit stops it", async () => {
	const overLimit = new ReadableStream({
		pull(controller) {
			controller.error(Object.assign(new Error('Too large'), { status: 413 }));
		}
	});

	expect((await post(overLimit)).status).toBe(413);
});
