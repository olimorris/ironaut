import type { RequestEvent } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_PLATES_KG, type Weights } from '#lib/equipment/index.ts';
import { eq } from 'drizzle-orm';
import { addAccount } from '#lib/server/auth/testing.ts';
import type { Db } from '#lib/server/db/index.ts';
import { equipment, users } from '#lib/server/db/schema.ts';
import { createTestDb } from '#lib/server/db/testing.ts';
import { addEquipment, listEquipment } from '#lib/server/equipment/index.ts';
import { readPlates } from '#lib/server/equipment/plates.ts';
import { setWeightUnit } from '#lib/server/weight/unit.ts';
import type { PageData } from './$types';
import { actions, load } from './+page.server.ts';
import Page from './+page.svelte';
import EquipmentForm from './EquipmentForm.svelte';
import {
	barFieldFor,
	describeEvery,
	fieldsFor,
	platesFieldFor,
	shortfall
} from './weight-fields.ts';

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

describe('bar weight', () => {
	const weights = { listKg: [20, 40] };
	const fields = { ...range, name: 'Bar', type: 'barbell' };
	const storedBar = (id: string) =>
		db.select().from(equipment).where(eq(equipment.id, id)).get()!.barKg;

	test('is saved, and shown again in the form', async () => {
		await send('add', { ...fields, bar: '15' });
		const { id, barKg } = named('Bar')!;
		expect(barKg).toBe(15);

		await send('change', { ...fields, id, bar: '0' });
		const piece = named('Bar')!;
		expect(piece.barKg).toBe(0);
		const { body } = render(EquipmentForm, { props: { piece, unit: 'kg', ondone: () => {} } });
		expect(body).toMatch(/name="bar"[^>]*value="0"/);
	});

	test('has a field only for a barbell', () => {
		for (const piece of listEquipment(db, ann)) {
			const { body } = render(EquipmentForm, { props: { piece, unit: 'kg', ondone: () => {} } });
			expect(body.includes('name="bar"')).toBe(piece.type === 'barbell');
		}
	});

	test('of another type is ignored', async () => {
		await send('add', { ...fields, type: 'cable', bar: 'x' });
		expect(named('Bar')).not.toHaveProperty('barKg');
		expect(storedBar(named('Bar')!.id)).toBeNull();
	});

	test.each(['kg', 'lb'] as const)(
		'that was never entered stays that way when saved untouched in %s',
		async (unit) => {
			await send('add', { ...fields, unit, bar: barFieldFor(undefined, unit) });
			const { id, barKg } = named('Bar')!;
			expect([barKg, storedBar(id)]).toEqual([20, null]);

			await send('change', { ...fields, unit, id, bar: barFieldFor(barKg, unit) });
			expect(storedBar(id)).toBeNull();
		}
	);

	test('typed in lb is saved as kg, and is left alone when untouched', async () => {
		await send('add', { ...fields, unit: 'lb', bar: '45' });
		expect(named('Bar')!.barKg).toBe(45 * 0.45359237);

		const { id } = addEquipment(db, ann, { name: 'Odd', type: 'barbell', weights, barKg: 17.123 });
		await send('change', {
			...fields,
			unit: 'lb',
			id,
			name: 'Odd',
			bar: barFieldFor(17.123, 'lb')
		});
		expect(storedBar(id)).toBe(17.123);
	});

	test.each([
		['', 'kg', '2000 kg'],
		['-1', 'kg', '2000 kg'],
		['2000.5', 'kg', '2000 kg'],
		['heavy', 'kg', '2000 kg'],
		['4410', 'lb', '4409 lb']
	])('of "%s" %s is refused beside its field', async (bar, unit, most) => {
		const before = listEquipment(db, ann);
		expect(await send('add', { ...fields, unit, bar })).toMatchObject({
			status: 400,
			data: { problems: { bar: `Enter a bar weight from 0 to ${most}.` } }
		});
		expect(listEquipment(db, ann)).toEqual(before);
	});
});

describe('plates', () => {
	const stored = (userId = ann) =>
		db.select().from(users).where(eq(users.id, userId)).get()!.platesKg;

	test('are the defaults until they are changed, and then the new list', async () => {
		expect(await openPage()).toContain('25, 20, 15, 10, 5, 2.5, 1.25 kg');

		await send('plates', { unit: 'kg', plates: '5, 20 0.5\n20 10' });

		expect(stored()).toEqual([20, 10, 5, 0.5]);
		expect(await openPage()).toContain('20, 10, 5, 0.5 kg');
		expect(readPlates(db, ben)).toEqual(DEFAULT_PLATES_KG);
	});

	test.each(['kg', 'lb'] as const)(
		'that were never entered stay that way when saved untouched in %s',
		async (unit) => {
			await send('plates', { unit, plates: platesFieldFor(DEFAULT_PLATES_KG, unit) });
			expect(stored()).toBeNull();
		}
	);

	test('typed in lb are saved as kg, and the ones left as they were keep their kg', async () => {
		setWeightUnit(db, ann, 'lb');
		expect(await openPage()).toContain('55.12, 44.09, 33.07, 22.05, 11.02, 5.51, 2.76 lb');

		await send('plates', { unit: 'lb', plates: '44.09 45 2.76' });

		expect(stored()).toEqual([45 * 0.45359237, 20, 1.25]);
	});

	test('that look the same once rounded are both kept when saved untouched', async () => {
		const platesKg = [20.001, 20];
		db.update(users).set({ platesKg }).where(eq(users.id, ann)).run();

		await send('plates', { unit: 'kg', plates: platesFieldFor(platesKg, 'kg') });

		expect(stored()).toEqual(platesKg);
	});

	test.each([
		[' ', 'kg', 'Enter at least one plate.'],
		['20, 0', 'kg', `"0" isn't a plate above 0 and up to 2000 kg.`],
		['20 -5', 'kg', `"-5" isn't a plate above 0 and up to 2000 kg.`],
		['2001', 'kg', `"2001" isn't a plate above 0 and up to 2000 kg.`],
		['4410', 'lb', `"4410" isn't a plate above 0 and up to 4409 lb.`],
		['20,10', 'kg', 'Put a space after each comma']
	])('of "%s" %s are refused beside the field', async (plates, unit, message) => {
		expect(await send('plates', { unit, plates })).toMatchObject({
			status: 400,
			data: { problems: { plates: expect.stringContaining(message) } }
		});
		expect(stored()).toBeNull();
	});
});
