import { describe, expect, test, vi } from 'vitest';
import { heavyDutySetup } from './fixtures';
import { currentFormat, migrateSetup } from './index';
import type { FormatMigration } from './migrations';

const list = vi.hoisted(() => ({ migrations: [] as FormatMigration[] }));

// The made-up formats: `made-up/1` calls the name `title`, and `made-up/2` calls it `label`.
vi.mock(import('./migrations'), () => ({ formatMigrations: list.migrations }));
list.migrations.push(
	{ from: 'made-up/1', migrate: ({ title, ...rest }) => ({ ...rest, label: title }) },
	{
		from: 'made-up/2',
		migrate: ({ label, ...rest }) => {
			if (label === undefined) throw new Error('label is missing');
			return { ...rest, name: label };
		}
	}
);

const { name, ...withoutName } = heavyDutySetup();

test('a setup in the current format comes back unchanged', () => {
	const setup = { ...heavyDutySetup(), schema: 'ironaut/1' };

	const result = migrateSetup(setup);

	expect(result).toEqual({ ok: true, setup: { ...heavyDutySetup(), schema: 'ironaut/1' } });
	expect('setup' in result && result.setup).toBe(setup);
});

test.each([
	['every step', { ...withoutName, schema: 'made-up/1', title: name }],
	['only the steps it needs', { ...withoutName, schema: 'made-up/2', label: name }]
])('an older setup goes through %s, in order', (_, older) => {
	const before = structuredClone(older);

	expect(migrateSetup(older)).toEqual({ ok: true, setup: heavyDutySetup() });
	expect(older).toEqual(before);
});

describe('setups that cannot be migrated', () => {
	test.each([
		['an unknown version', { schema: 'ironaut/99' }, /"ironaut\/99".*"made-up\/1".*"ironaut\/1"/],
		['a version that is not text', { schema: 1 }, /^Unknown format 1\./],
		['no version', { name }, /^Missing required field$/],
		['no setup', null, /^Missing required field$/]
	])('%s gives an error that names `schema`', (_, input, message) => {
		expect(migrateSetup(input)).toEqual({
			ok: false,
			errors: [{ path: 'schema', message: expect.stringMatching(message) }]
		});
	});

	test('a step that fails says which one', () => {
		expect(migrateSetup({ ...withoutName, schema: 'made-up/2' })).toEqual({
			ok: false,
			errors: [
				{
					path: '',
					message: `Couldn't be changed from made-up/2 to ${currentFormat}: label is missing`
				}
			]
		});
	});
});

// Fails if `schema.ts` moves to a new format without a migration from the one before.
test('the shipped list has every format before the current one, and nothing made up', async () => {
	const shipped = await vi.importActual<typeof import('./migrations')>('./migrations');
	const currentNumber = Number(/^ironaut\/(\d+)$/.exec(currentFormat)?.[1]);

	expect(shipped.formatMigrations.map(({ from }) => from)).toEqual(
		Array.from({ length: currentNumber - 1 }, (_, index) => `ironaut/${index + 1}`)
	);
});
