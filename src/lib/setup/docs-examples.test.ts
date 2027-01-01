import { describe, expect, test } from 'vitest';
import { exerciseIds } from '../exercises';
import { heavyDutySetup } from './fixtures';
import { setupExportSchema, validateSetup } from './index';
import { setupSchema, type Setup } from './schema';

// Checks the example setups in the docs. A ```json block can be:
// - a whole setup, which has `schema`
// - an export file, which has `format`
// - an API reply or request with a whole setup in `setup`
// - part of a setup, with only top-level setup fields, which is checked inside a small valid setup
// Any other block fails, unless `blocksWithoutSetup` lists it.

/** The top-level fields of each block that isn't a setup, by file. */
const blocksWithoutSetup: Record<string, string[]> = {
	'docs/reference/api.md': [
		'id, date, startedAt, setupDay',
		'id, sessionId, exercise, equipment, position, weightKg, fullReps, partialReps, restPauseReps, isWarmup, reachedFailure, setupRevision, completedAt',
		'lowestKg, highestKg, stepKg',
		'listKg',
		'message, field, workoutsClearedAt'
	],
	'docs/reference/rule-cases.md': ['name, input, expected']
};

const documents = import.meta.glob<string>(
	['../../../README.md', '../../../docs/{guide,reference}/**/*.md'],
	{ eager: true, query: '?raw', import: 'default' }
);

const setupFields = Object.keys(setupSchema.shape);

const examples = Object.entries(documents).flatMap(([path, markdown]) =>
	[...markdown.matchAll(/^([ \t]*)```json[^\n]*\n([\s\S]*?)^\1```/gm)].map((match) => {
		const file = path.replaceAll('../', '');
		const line = markdown.slice(0, match.index).split('\n').length;
		return { file, where: `${file}:${line}`, source: match[2] };
	})
);

const setupExamples = examples.filter(({ file, source }) => !isListedWithoutSetup(file, source));

function isListedWithoutSetup(file: string, source: string) {
	const fields = Object.keys(JSON.parse(source)).join(', ');
	return blocksWithoutSetup[file]?.includes(fields) ?? false;
}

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

function setupIn(value: object): unknown {
	if ('schema' in value) return value;
	if ('setup' in value) return value.setup;
	if (isSetupPart(value)) return completeSetup(value);

	const fields = Object.keys(value).join(', ');
	throw new Error(
		`Not a setup: its top-level fields are ${fields}. Fix a misspelt field, or add the block to blocksWithoutSetup.`
	);
}

function check(value: object) {
	if ('format' in value) {
		const { setup, exercises } = setupExportSchema.parse(value);
		return validateSetup(setup, new Set([...exerciseIds, ...exercises.map(({ id }) => id)]));
	}
	return validateSetup(setupIn(value), exerciseIds);
}

describe('example setups in the docs', () => {
	test('are found', () => {
		const files = new Set(setupExamples.map(({ file }) => file));

		expect([...files]).toEqual(
			expect.arrayContaining([
				'docs/reference/api.md',
				'docs/reference/progression.md',
				'docs/reference/setup-format.md',
				'docs/reference/workout-screen.md'
			])
		);
	});

	test.each(setupExamples)('$where is valid', ({ source }) => {
		expect(check(JSON.parse(source))).toMatchObject({ ok: true });
	});

	test('fail when a field is misspelt', () => {
		expect(() => check({ progresion: {} })).toThrow('Not a setup');
	});

	test('fail when a setup inside an API reply is invalid', () => {
		expect(check({ revision: 3, setup: { schema: 'ironaut/1' } })).toMatchObject({ ok: false });
	});
});
