import { expect, test, vi } from 'vitest';
import {
	ann,
	db,
	open,
	page,
	press,
	pressNamed,
	signIn,
	SOON,
	startApp
} from '#lib/offline/testing.ts';
import { addEquipment, removeEquipment } from '#lib/server/equipment/index.ts';

/** Changing equipment in a real browser, after it was removed somewhere else. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

const save = () => press('dialog[open] form[action="?/change"] button[type="submit"]');

async function remove() {
	await pressNamed('Remove');
	await pressNamed('Yes, remove');
}

test.each([
	{ button: 'Save', submit: save },
	{ button: 'Remove', submit: remove }
])('$button takes equipment that is already gone off the list', async ({ submit }) => {
	const { id } = addEquipment(db, ann, {
		name: 'Old Plates',
		type: 'barbell',
		weights: { listKg: [20, 40] }
	});
	await signIn();
	await open('/settings/equipment');
	// A page refresh would lose this.
	await page.evaluate(() => (document.body.dataset.isSamePage = 'true'));

	await pressNamed('Edit Old Plates');
	await page.waitForSelector('dialog[open]');
	expect(removeEquipment(db, ann, id)).toBe(true);
	await submit();

	await vi.waitFor(async () => {
		expect(await page.$('main [aria-label="Edit Old Plates"]')).toBeNull();
	}, SOON);
	const panelText = await page.$eval('dialog[open]', (panel) => (panel as HTMLElement).innerText);
	expect(panelText).toContain('That equipment has already been removed.');
	expect(await page.evaluate(() => document.body.dataset.isSamePage)).toBe('true');
});
