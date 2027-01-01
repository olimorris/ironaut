import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, test } from 'vitest';
import { exerciseIds, fiveByFiveSetup, heavyDutySetup, supersetSetup } from './fixtures';
import { setupJsonSchema, validateSetup, type Setup } from './index';

const matchesJsonSchema = new Ajv2020({ allErrors: true }).compile(setupJsonSchema);

type Path = (string | number)[];

/** Returns the Heavy Duty setup with one field replaced, or removed when `value` is undefined. */
function heavyDutyWith(path: Path, value: unknown): unknown {
	const setup = heavyDutySetup();
	const parents = path.slice(0, -1);
	const field = path[path.length - 1];
	const parent = parents.reduce<Record<string | number, unknown>>(
		(current, key) => current[key] as Record<string | number, unknown>,
		setup
	);
	if (value === undefined) {
		delete parent[field];
	} else {
		parent[field] = value;
	}
	return setup;
}

function errorsFor(input: unknown) {
	const result = validateSetup(input, exerciseIds);
	return result.ok ? [] : result.errors;
}

const pathsFor = (input: unknown) => errorsFor(input).map(({ path }) => path);

const exercise: Path = ['programme', 'days', 'push', 'exercises', 0];
const rules: Path = ['progression', 'double'];
const workout: Path = ['screens', 'workout'];

describe('valid setups', () => {
	test.each([
		['Heavy Duty', heavyDutySetup()],
		['5x5', fiveByFiveSetup()],
		['one with notes, rests, a superset and a workout style', supersetSetup()]
	])('%s passes both checks', (_name, setup) => {
		expect(validateSetup(setup, exerciseIds)).toEqual({ ok: true, setup });
		expect(matchesJsonSchema(setup)).toBe(true);
	});

	test('leaves omitted options out instead of filling in defaults', () => {
		const setup = heavyDutyWith([...workout, 4], { component: 'rep-stepper' });

		expect(validateSetup(setup, exerciseIds)).toEqual({ ok: true, setup });
	});
});

describe('structural mistakes, which the JSON Schema also rejects', () => {
	test.each<[string, Path, unknown, string, string]>([
		['wrong type', ['name'], 5, 'name', 'Must be text'],
		[
			'wrong type in a list',
			[...exercise, 'sets'],
			'1',
			'programme.days.push.exercises[0].sets',
			'Must be a number'
		],
		[
			'fraction',
			[...exercise, 'sets'],
			1.5,
			'programme.days.push.exercises[0].sets',
			'Must be a whole number'
		],
		['wrong version', ['schema'], 'ironaut/2', 'schema', 'Must be "ironaut/1"'],
		['missing top-level field', ['voice'], undefined, 'voice', 'Missing required field'],
		[
			'missing nested field',
			[...exercise, 'repRange'],
			undefined,
			'programme.days.push.exercises[0].repRange',
			'Missing required field'
		],
		[
			'missing weight',
			[...rules, 2, 'then', 'weight'],
			undefined,
			'progression.double[2].then.weight',
			'Missing required field'
		],
		['unknown top-level field', ['theme'], 'dark', 'theme', 'Unknown field'],
		[
			'unknown nested field',
			[...exercise, 'tempo'],
			'4-1-4',
			'programme.days.push.exercises[0].tempo',
			'Unknown field'
		],
		[
			'unknown condition',
			[...rules, 0, 'when', 'mood'],
			1,
			'progression.double[0].when.mood',
			'Unknown field'
		],
		[
			'unknown component option',
			[...workout, 1, 'size'],
			'large',
			'screens.workout[1].size',
			'Unknown field'
		],
		[
			'zero sets',
			[...exercise, 'sets'],
			0,
			'programme.days.push.exercises[0].sets',
			'Must be 1 or more'
		],
		[
			'percent of 0',
			['warmups', 'two-step', 0, 'percent'],
			0,
			'warmups.two-step[0].percent',
			'Must be above 0'
		],
		[
			'percent over 100',
			['warmups', 'two-step', 0, 'percent'],
			101,
			'warmups.two-step[0].percent',
			'Must be 100 or less'
		],
		[
			'negative rest days',
			['programme', 'minRestDays'],
			-1,
			'programme.minRestDays',
			'Must be 0 or more'
		],
		['empty name', ['name'], '', 'name', 'Must not be empty'],
		[
			'empty rotation',
			['programme', 'rotation'],
			[],
			'programme.rotation',
			'Must have at least 1 item'
		],
		[
			'no exercises',
			['programme', 'days', 'push', 'exercises'],
			[],
			'programme.days.push.exercises',
			'Must have at least 1 item'
		],
		['no rules', rules, [], 'progression.double', 'Must have at least 1 item'],
		[
			'badly formed exercise ID',
			[...exercise, 'exercise'],
			'Bench Press',
			'programme.days.push.exercises[0].exercise',
			'Must be an exercise ID: lowercase words or numbers joined by hyphens'
		],
		[
			'three-part rep range',
			[...exercise, 'repRange'],
			[6, 8, 10],
			'programme.days.push.exercises[0].repRange',
			'Must be [min, max], two whole numbers of 1 or more'
		],
		[
			'empty when',
			[...rules, 0, 'when'],
			{},
			'progression.double[0].when',
			'Must have at least one condition'
		],
		[
			'unknown rep threshold',
			[...rules, 1, 'when', 'allSetsAtLeast'],
			'range.mid',
			'progression.double[1].when.allSetsAtLeast',
			'Must be a whole number of 1 or more, "range.min" or "range.max"'
		],
		[
			'zero rep threshold',
			[...rules, 1, 'when', 'allSetsAtLeast'],
			0,
			'progression.double[1].when.allSetsAtLeast',
			'Must be 1 or more'
		],
		[
			'unknown weight change',
			[...rules, 2, 'then', 'weight'],
			'double',
			'progression.double[2].then.weight',
			'Must be "hold", "increase" or { "reduce": <percent> }'
		],
		[
			'reduce by 100',
			[...rules, 2, 'then', 'weight'],
			{ reduce: 100 },
			'progression.double[2].then.weight.reduce',
			'Must be below 100'
		],
		[
			'reduce by text',
			[...rules, 2, 'then', 'weight'],
			{ reduce: '10' },
			'progression.double[2].then.weight.reduce',
			'Must be a number'
		],
		[
			'unknown field beside reduce',
			[...rules, 2, 'then', 'weight'],
			{ reduce: 10, unit: 'kg' },
			'progression.double[2].then.weight.unit',
			'Unknown field'
		],
		[
			'unknown size',
			[...workout, 0, 'size'],
			'huge',
			'screens.workout[0].size',
			'Must be one of "small", "medium", "large"'
		],
		[
			'negative start',
			[...workout, 4, 'start'],
			-1,
			'screens.workout[4].start',
			'Must be 0 or more'
		],
		[
			'empty note',
			[...exercise, 'note'],
			'',
			'programme.days.push.exercises[0].note',
			'Must not be empty'
		],
		[
			'empty superset label',
			[...exercise, 'superset'],
			'',
			'programme.days.push.exercises[0].superset',
			'Must not be empty'
		],
		[
			'negative rest',
			[...exercise, 'restSeconds'],
			-1,
			'programme.days.push.exercises[0].restSeconds',
			'Must be 0 or more'
		],
		[
			'fractional rest',
			[...exercise, 'restSeconds'],
			1.5,
			'programme.days.push.exercises[0].restSeconds',
			'Must be a whole number of seconds, 0 or more, or a list with one for each set'
		],
		[
			'negative rest in a list',
			[...exercise, 'restSeconds'],
			[-1],
			'programme.days.push.exercises[0].restSeconds[0]',
			'Must be 0 or more'
		],
		[
			'fractional rest in a list',
			[...exercise, 'restSeconds'],
			[1.5],
			'programme.days.push.exercises[0].restSeconds[0]',
			'Must be a whole number'
		],
		[
			'empty list of rests',
			[...exercise, 'restSeconds'],
			[],
			'programme.days.push.exercises[0].restSeconds',
			'Must have at least 1 item'
		],
		[
			'unknown workout style',
			['screens', 'workoutStyle'],
			'two-page',
			'screens.workoutStyle',
			'Must be one of "one-page", "one-set"'
		]
	])('%s', (_name, path, value, expectedPath, message) => {
		const setup = heavyDutyWith(path, value);

		expect(errorsFor(setup)).toEqual([{ path: expectedPath, message }]);
		expect(matchesJsonSchema(setup)).toBe(false);
	});

	test.each([
		['unknown', { component: 'confetti' }],
		['missing', {}]
	])('%s component name', (_name, component) => {
		const setup = heavyDutyWith([...workout, 1], component);

		expect(errorsFor(setup)).toEqual([
			{
				path: 'screens.workout[1].component',
				message: expect.stringContaining('"target", "last-time"')
			}
		]);
		expect(matchesJsonSchema(setup)).toBe(false);
	});

	test.each([null, undefined, [], 'setup'])('%j instead of a setup', (input) => {
		expect(pathsFor(input)).toEqual(['']);
	});

	test('returns every structural mistake together', () => {
		const setup = {
			...heavyDutySetup(),
			name: 5,
			theme: 'dark',
			accent: 'red',
			warmups: { ramp: [{ percent: 120 }] },
			voice: undefined
		};

		expect(pathsFor(setup).sort()).toEqual([
			'accent',
			'name',
			'theme',
			'voice',
			'warmups.ramp[0].percent',
			'warmups.ramp[0].reps'
		]);
	});
});

test('rejects a rep range with its min above its max', () => {
	expect(errorsFor(heavyDutyWith([...exercise, 'repRange'], [8, 6]))).toEqual([
		{
			path: 'programme.days.push.exercises[0].repRange',
			message: 'The min must not be higher than the max'
		}
	]);
});

test('quotes keys that would make a path ambiguous', () => {
	expect(pathsFor(heavyDutyWith(['voice', 'v1.0 cue'], 5))).toEqual(['voice["v1.0 cue"]']);
});

describe('references and rules', () => {
	test.each<[string, Path, unknown, string, string]>([
		[
			'rotation day',
			['programme', 'rotation'],
			['push', 'pull'],
			'programme.rotation[1]',
			'"pull"'
		],
		[
			'exercise ID',
			[...exercise, 'exercise'],
			'leg-press',
			'programme.days.push.exercises[0].exercise',
			'"leg-press"'
		],
		[
			'warm-up',
			[...exercise, 'warmup'],
			'ramp',
			'programme.days.push.exercises[0].warmup',
			'"ramp"'
		],
		[
			'progression',
			[...exercise, 'progression'],
			'linear',
			'programme.days.push.exercises[0].progression',
			'"linear"'
		],
		[
			'inherited object key',
			[...exercise, 'progression'],
			'constructor',
			'programme.days.push.exercises[0].progression',
			'"constructor"'
		],
		['flag', [...rules, 0, 'then', 'flag'], 'tired', 'progression.double[0].then.flag', '"tired"'],
		[
			'last rule with a when',
			[...rules, 2, 'when'],
			{ declines: 1 },
			'progression.double[2].when',
			'last rule must not'
		],
		[
			'earlier rule without a when',
			[...rules, 0, 'when'],
			undefined,
			'progression.double[0].when',
			'Only the last rule'
		],
		['voice placeholder', ['voice', 'decline'], 'Down on {lift}', 'voice.decline', '{lift}'],
		[
			'wording placeholder',
			[...workout, 0, 'wording'],
			'{reps} to go',
			'screens.workout[0].wording',
			'{reps}'
		]
	])('%s', (_name, path, value, expectedPath, messagePart) => {
		expect(errorsFor(heavyDutyWith(path, value))).toEqual([
			{ path: expectedPath, message: expect.stringContaining(messagePart) }
		]);
	});
});

test.each([[[60]], [[60, 60, 60]]])('rejects the rests %j for 2 sets', (restSeconds) => {
	const setup = heavyDutySetup();
	Object.assign(setup.programme.days.push.exercises[0], { sets: 2, restSeconds });

	expect(errorsFor(setup)).toEqual([
		{
			path: 'programme.days.push.exercises[0].restSeconds',
			message: `Must have one rest for each set: \`sets\` is 2, but this list has ${restSeconds.length}. Use a single number for the same rest after every set`
		}
	]);
});

describe('supersets', () => {
	/** A setup whose days have exercises with these superset labels, where `-` has none. */
	function setupWithLabels(...days: string[]): Setup {
		const setup = fiveByFiveSetup();
		const [exercise] = setup.programme.days.a.exercises;
		const exercisesOf = (labels: string) =>
			labels
				.split(' ')
				.map((label) => (label === '-' ? { ...exercise } : { ...exercise, superset: label }));
		setup.programme.rotation = days.map((_, index) => `day${index}`);
		setup.programme.days = Object.fromEntries(
			days.map((labels, index) => [
				`day${index}`,
				{ name: `Day ${index}`, exercises: exercisesOf(labels) }
			])
		);
		return setup;
	}

	test.each([
		['a pair', ['- a a -']],
		['two side by side', ['a a b b b']],
		['the same label in two days', ['a a', 'a a']],
		['a name every object has', ['constructor constructor']]
	])('%s is allowed', (_name, days) => {
		expect(errorsFor(setupWithLabels(...days))).toEqual([]);
	});

	test.each([
		['only one exercise', ['- a'], 1, 'No other exercise in this day'],
		['two exercises apart', ['a - a'], 2, 'must be next to each other'],
		['a pair and one apart', ['a a - a'], 3, 'must be next to each other'],
		['one in a pair in another day', ['a', 'a a'], 0, 'No other exercise in this day']
	])('a label on %s is refused', (_name, days, index, messagePart) => {
		expect(errorsFor(setupWithLabels(...days))).toEqual([
			{
				path: `programme.days.day0.exercises[${index}].superset`,
				message: expect.stringContaining(messagePart)
			}
		]);
	});
});

// JSON.parse makes `__proto__` an ordinary key, so a setup can contain one.
test.each<[string, Path]>([
	['voice', ['voice']],
	['warmups', ['warmups']],
	['progression', ['progression']],
	['programme.days', ['programme', 'days']]
])('rejects a "__proto__" key in %s instead of dropping it', (partPath, path) => {
	const setup = heavyDutyWith(path, JSON.parse('{ "__proto__": "text" }'));

	expect(pathsFor(setup)).toContain(`${partPath}.__proto__`);
});

describe('workout screen', () => {
	const target = { component: 'target' };
	const weightStepper = { component: 'weight-stepper' };
	const repStepper = { component: 'rep-stepper' };
	const doneButton = { component: 'done-button' };

	test.each([
		['reps', [target, doneButton], 'No way to enter reps. Add `rep-stepper`'],
		[
			'weight',
			[repStepper, doneButton],
			'No way to enter weight. Add `weight-stepper` or `target`'
		],
		['save', [weightStepper, repStepper], 'No way to save the set. Add `done-button`']
	])('is rejected with no way to enter or do: %s', (_name, components, message) => {
		expect(errorsFor(heavyDutyWith(workout, components))).toEqual([
			{ path: 'screens.workout', message }
		]);
	});

	test('reports everything an empty screen is missing', () => {
		expect(errorsFor(heavyDutyWith(workout, []))).toHaveLength(3);
	});

	test.each([
		['target and no weight-stepper', target],
		['weight-stepper and no target', weightStepper]
	])('passes with %s', (_name, weightEntry) => {
		expect(errorsFor(heavyDutyWith(workout, [weightEntry, repStepper, doneButton]))).toEqual([]);
	});
});

test('describes every field in the JSON Schema', () => {
	const undescribed: string[] = [];

	function visit(node: unknown, path: string) {
		if (typeof node !== 'object' || node === null) {
			return;
		}
		const { properties } = node as { properties?: Record<string, { description?: string }> };
		for (const [name, field] of Object.entries(properties ?? {})) {
			if (!field.description) {
				undescribed.push(`${path}.${name}`);
			}
		}
		for (const [key, child] of Object.entries(node)) {
			visit(child, `${path}.${key}`);
		}
	}
	visit(setupJsonSchema, 'setup');

	expect(undescribed).toEqual([]);
});
