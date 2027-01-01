import { expect, test, vi } from 'vitest';
import {
	ann,
	db,
	open,
	page,
	press,
	pressNamed,
	see,
	signIn,
	site,
	startApp
} from '#lib/offline/testing.ts';
import { listUserExercises } from '#lib/server/exercises/index.ts';

/** Adding exercises in a real browser, when the reply to the first try never arrives. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

const customNames = () =>
	listUserExercises(db, ann)
		.filter((exercise) => exercise.isCustom)
		.map((exercise) => exercise.name)
		.sort();

const sentForms = () => site.requests.filter((sent) => sent === 'POST /exercises?/add');

async function fillIn(name: string) {
	await page.type('dialog[open] input[name="name"]', name);
	await press('dialog[open] input[name="equipment"][value="barbell"]');
	await press('dialog[open] input[name="mainMuscles"][value="abs"]');
}

const submit = () => press('dialog[open] button[type="submit"]');

/** The server saves the exercise, and the connection drops before the page hears. */
async function submitAndLoseReply() {
	const reply = site.hold('/exercises?/add');
	await submit();
	await reply.answered;
	await site.set('stopped');
	reply.release();
	await see("Couldn't save. Check your connection and try again.");
	await site.set('up');
}

test('an exercise whose reply was lost is added once, and the next one is added too', async () => {
	await signIn();
	await open('/exercises');

	await pressNamed('Add exercise');
	await fillIn('Zercher Carry');
	await submitAndLoseReply();
	expect(customNames()).toEqual(['Zercher Carry']);

	// Sent again from the same panel, and the reply is lost again, so the page's data never reloads.
	await submitAndLoseReply();
	expect(sentForms()).toHaveLength(2);
	expect(customNames()).toEqual(['Zercher Carry']);

	await press('dialog[open] button[aria-label="Close"]');
	await page.waitForSelector('dialog[open]', { hidden: true });
	await pressNamed('Add exercise');
	await fillIn('Atlas Lift');
	await submit();
	await see('Added Atlas Lift.');
	expect(customNames()).toEqual(['Atlas Lift', 'Zercher Carry']);
});
