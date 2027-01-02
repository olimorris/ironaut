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
	SOON,
	startApp
} from '#lib/offline/testing.ts';
import { listEquipment } from '#lib/server/equipment/index.ts';
import { readPlates } from '#lib/server/equipment/plates.ts';

/** Entering the bar weight and plates in a real browser. */

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
startApp();

const field = (name: string) => `dialog[open] input[name="${name}"]`;
const valueOf = (name: string) =>
	page.$eval(field(name), (input) => (input as HTMLInputElement).value);

/** Types over what's in a field. */
async function fill(name: string, text: string) {
	const input = (await page.waitForSelector(field(name)))!;
	await input.evaluate((element) => (element as HTMLInputElement).select());
	await input.type(text);
}

const submit = (action: string) =>
	press(`dialog[open] form[action="?/${action}"] button[type="submit"]`);

test('a new barbell has a bar weight, and other types have none', async () => {
	await signIn();
	await open('/settings/equipment');
	await pressNamed('Add');
	await press(field('type') + '[value="barbell"]');
	await page.waitForSelector(field('bar'));
	expect(await valueOf('bar')).toBe('20');
	await press(field('type') + '[value="cable"]');
	await vi.waitFor(async () => expect(await page.$(field('bar'))).toBeNull(), SOON);

	await press(field('type') + '[value="barbell"]');
	await fill('name', 'Short bar');
	await fill('lowest', '10');
	await fill('highest', '50');
	await fill('step', '5');
	await fill('bar', '-1');
	await submit('add');
	await see('Enter a bar weight from 0 to 2000 kg.');
	await fill('bar', '12.5');
	await submit('add');
	await see('Added Short bar.');

	await open('/settings/equipment');
	await pressNamed('Edit Short bar');
	await page.waitForSelector(field('bar'));
	expect(await valueOf('bar')).toBe('12.5');
	expect(listEquipment(db, ann).at(-1)).toMatchObject({ name: 'Short bar', barKg: 12.5 });
});

test('plates are changed on the page, and kept after a reload', async () => {
	await signIn();
	await open('/settings/equipment');
	await see('25, 20, 15, 10, 5, 2.5, 1.25 kg');
	await pressNamed('Edit plates');
	await fill('plates', '20 0');
	await submit('plates');
	await see(`"0" isn't a plate above 0 and up to 2000 kg.`);
	await fill('plates', '5 20 10 20');
	await submit('plates');
	await see('Saved your plates.');
	await see('20, 10, 5 kg');

	await open('/settings/equipment');
	await see('20, 10, 5 kg');
	expect(readPlates(db, ann)).toEqual([20, 10, 5]);
});
