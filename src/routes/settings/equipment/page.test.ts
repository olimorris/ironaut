import type { RequestEvent } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Weights } from '#lib/equipment/index.ts';
import { addAccount } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { addEquipment, listEquipment } from '#lib/server/equipment/index.ts';
import { setWeightUnit } from '#lib/server/weight/unit.ts';
import type { PageData } from './$types';
import { actions, load } from './+page.server.ts';
import Page from './+page.svelte';
import { describeEvery, fieldsFor, shortfall } from './weight-fields.ts';

let db: Db;
let ann: number;
let ben: number;

vi.mock(import('#lib/server/db/index.ts'), async (original) => ({
	...(await original()),
	getDb: () => db
}));

beforeEach(async () => {
	db = createTestDb();
	ann = (await addAccount(db, 'Ann')).id;
	ben = (await addAccount(db, 'Ben')).id;
});

/** Sends a form to one of the page's actions, as Ann unless told otherwise. */
async function send(action: keyof typeof actions, fields: Record<string, string>, userId = ann) {
	const body = new URLSearchParams(fields);
	const request = new Request('http://localhost/settings/equipment', { method: 'POST', body });
	const event = { request, locals: { user: { id: userId } } };
	return actions[action](event as unknown as RequestEvent as never);
}

async function openPage() {
	const event = { locals: { user: { id: ann } } };
	const data = (await load(event as unknown as Parameters<typeof load>[0])) as PageData;
	return render(Page, { props: { data } as never }).body;
}

const named = (name: string) => listEquipment(db, ann).find((piece) => piece.name === name);

const range = { unit: 'kg', kind: 'range', lowest: '10', highest: '20', step: '5', list: '' };

test('the page lists the starting equipment and says to check it', async () => {
	const body = await openPage();

	expect(body).toContain('already added starting equipment');
	expect(body).toContain('against what your gym has');
	expect(body).toContain('20 to 300 kg in 2.5 kg steps');
});

test("shows weights in the person's unit", async () => {
	setWeightUnit(db, ann, 'lb');

	expect(await openPage()).toContain('44.09 to 661.39 lb in 5.51 lb steps');
});

test('adds, changes and removes equipment', async () => {
	await send('add', { ...range, name: 'Plates', type: 'barbell' });
	const { id } = named('Plates')!;
	expect(named('Plates')!.weights).toEqual({ lowestKg: 10, highestKg: 20, stepKg: 5 });

	await send('change', { ...range, id, name: 'Kettlebells', kind: 'list', list: '8, 12.5 16\n24' });
	expect(named('Kettlebells')!.weights).toEqual({ listKg: [8, 12.5, 16, 24] });

	await send('remove', { id });
	expect(named('Kettlebells')).toBeUndefined();
});

test('saves what was typed in lb as kg', async () => {
	await send('add', {
		...range,
		unit: 'lb',
		name: 'Plates',
		type: 'barbell',
		lowest: '45',
		highest: '135'
	});

	expect(named('Plates')!.weights).toEqual({
		lowestKg: 45 * 0.45359237,
		highestKg: 135 * 0.45359237,
		stepKg: 5 * 0.45359237
	});
});

test.each<[string, Weights]>([
	['a range', { lowestKg: 20, highestKg: 100, stepKg: 2.5 }],
	['a list', { listKg: [10, 20, 30] }]
])('saving %s untouched in lb leaves the stored kg alone', async (_, weights) => {
	setWeightUnit(db, ann, 'lb');
	const { id } = addEquipment(db, ann, { name: 'Plates', type: 'barbell', weights });

	await send('change', { ...fieldsFor(weights, 'lb'), unit: 'lb', id, name: 'Iron' });

	expect(named('Iron')!.weights).toEqual(weights);
});

describe('bad input', () => {
	test.each([
		[{ name: ' ' }, 'name', 'Enter a name'],
		[{ type: '' }, 'type', 'Choose one of'],
		[{ lowest: '' }, 'lowest', 'Enter a lowest weight from 0 to 2000 kg.'],
		[{ lowest: '30' }, 'highest', "can't be below the lowest"],
		[{ step: '0' }, 'step', 'Enter a step above 0'],
		[{ step: '0.001' }, 'step', 'Use a bigger step'],
		[{ unit: 'lb', highest: '5000' }, 'highest', 'from 0 to 4409 lb'],
		[{ kind: 'list', list: '' }, 'list', 'Enter at least one weight.'],
		[{ kind: 'list', list: '5, ten' }, 'list', `"ten" isn't a weight`],
		[{ kind: 'list', list: '5,10' }, 'list', 'Put a space after each comma']
	])('%j is explained and saves nothing', async (change, field, message) => {
		const before = listEquipment(db, ann);

		const result = await send('add', { ...range, name: 'Plates', type: 'barbell', ...change });

		expect(result).toMatchObject({
			status: 400,
			data: { problems: { [field]: expect.stringContaining(message) } }
		});
		expect(listEquipment(db, ann)).toEqual(before);
	});

	test('a blank form names every problem at once and saves nothing', async () => {
		const before = listEquipment(db, ann);

		const result = await send('add', { ...range, name: '', type: '', lowest: '' });

		expect(result).toMatchObject({
			status: 400,
			data: {
				problems: {
					name: expect.stringContaining('Enter a name'),
					type: expect.stringContaining('Choose one of'),
					lowest: expect.stringContaining('Enter a lowest weight')
				}
			}
		});
		expect(listEquipment(db, ann)).toEqual(before);
	});
});

test("another person's equipment can't be changed or removed", async () => {
	const { id, name } = listEquipment(db, ann)[0];

	const changed = await send('change', { ...range, id, name: 'Mine now' }, ben);
	const removed = await send('remove', { id }, ben);

	expect(changed).toMatchObject({ status: 404 });
	expect(removed).toMatchObject({ status: 404 });
	expect(named(name)).toBeDefined();
});

test('shows the resulting weights, and says when a range stops short', () => {
	const weights = { lowestKg: 10, highestKg: 18, stepKg: 5 };

	expect(describeEvery(weights, 'kg')).toBe('10, 15 kg');
	expect(shortfall(weights, 'kg')).toBe("The steps don't land on 18 kg, so the heaviest is 15 kg.");
});
