import { describe, expect, test } from 'vitest';
import { exerciseIds } from '../exercises';
import { heavyDutySetup } from './fixtures';
import { setupExportSchema, validateSetup } from './index';
import { setupSchema, type Setup } from './schema';

// Checks the example setups in the docs. A ```json block is a whole setup (it has `schema`), an
// export file (`format`), or a part of a setup (only top-level setup fields), which is checked inside
// a small valid setup. Blocks with any other fields aren't setups.

const documents = import.meta.glob<string>(
	['../../../README.md', '../../../docs/{guide,reference}/**/*.md'],
	{ eager: true, query: '?raw', import: 'default' }
);

const setupFields = Object.keys(setupSchema.shape);

const examples = Object.entries(documents).flatMap(([path, markdown]) =>
	[...markdown.matchAll(/^([ \t]*)```json[^\n]*\n([\s\S]*?)^\1```/gm)].map((match) => {
		const line = markdown.slice(0, match.index).split('\n').length;
		return { where: `${path.replaceAll('../', '')}:${line}`, source: match[2] };
	})
);

function isSetupPart(value: object) {
	const keys = Object.keys(value);
	return keys.length > 0 && keys.every((key) => setupFields.includes(key));
}

/** Adds named warm-ups, rules and messages to the base setup's, which its exercise still uses. */
function completeSetup(part: Partial<Setup>): Setup {
	const base = heavyDutySetup();
	return {
		...base,
		...part,
		warmups: { ...base.warmups, ...part.warmups },
		progression: { ...base.progression, ...part.progression },
		voice: { ...base.voice, ...part.voice }
	};
}

function setupIn(value: object) {
	if ('schema' in value) return value;
	return isSetupPart(value) ? completeSetup(value) : undefined;
}

function check(value: object) {
	if ('format' in value) {
		const { setup, exercises } = setupExportSchema.parse(value);
		return validateSetup(setup, new Set([...exerciseIds, ...exercises.map(({ id }) => id)]));
	}
	const setup = setupIn(value);
	return setup && validateSetup(setup, exerciseIds);
}

describe('example setups in the docs', () => {
	test('are found', () => {
		const files = new Set(examples.map(({ where }) => where.split(':')[0]));

		expect([...files]).toEqual(
			expect.arrayContaining([
				'docs/reference/api.md',
				'docs/reference/progression.md',
				'docs/reference/setup-format.md',
				'docs/reference/workout-screen.md'
			])
		);
	});

	test.each(examples)('$where is valid', ({ source }) => {
		const result = check(JSON.parse(source));

		if (result) expect(result).toMatchObject({ ok: true });
	});
});
