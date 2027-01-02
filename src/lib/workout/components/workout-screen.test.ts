import { readdirSync, readFileSync } from 'node:fs';
import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { afterEach, describe, expect, test } from 'vitest';
import { defaultSetup, fiveByFiveExampleSetup, heavyDutyExampleSetup } from '#lib/setup/index.ts';
import { drawableComponents } from './registry.ts';
import type { WorkoutChanges, WorkoutComponentProps, WorkoutValues } from './types.ts';
import WorkoutScreen from './WorkoutScreen.svelte';

const values: WorkoutValues = {
	exercise: 'Bench press',
	unit: 'kg',
	targetWeight: 80,
	aimReps: 8,
	weight: 82.5,
	load: { equipment: 'barbell', weightKg: 82.5, platesPerSide: { platesPerSideKg: [25, 5, 1.25] } },
	nextWeightDown: 80,
	nextWeightUp: 85,
	reps: 7,
	partials: 2,
	restPauseReps: 3,
	previousSessions: [
		{
			date: '2026-12-28',
			sets: [
				{ weight: 80, reps: 8 },
				{ weight: 80, reps: 7, partials: 1 },
				{ weight: 75, reps: 6, restPauseReps: 2 }
			]
		},
		{ date: '2026-12-21', sets: [{ weight: 77.5, reps: 8 }] },
		{ date: '2026-12-14', sets: [{ weight: 75, reps: 8 }] }
	],
	warmupSets: [
		{ weight: 40, reps: 8 },
		{ weight: 57.5, reps: 4 }
	],
	cueMessage: 'Finish with a rep still in you.',
	nextExercise: 'Lat pulldown',
	lastSetSavedAt: null,
	timerStartPressedAt: {}
};

const ignore = () => {};
const changes: WorkoutChanges = {
	onWeightChange: ignore,
	onRepsChange: ignore,
	onPartialsChange: ignore,
	onRestPauseRepsChange: ignore,
	onTimerStart: ignore,
	onDone: ignore
};

/** The HTML drawn, without the comments Svelte leaves in it. */
function draw(workout: unknown, changedValues: Partial<WorkoutValues> = {}) {
	const { body } = render(WorkoutScreen, {
		props: { workout, values: { ...values, ...changedValues }, changes },
		// Svelte needs this to catch errors when it draws on the server. SvelteKit passes its own.
		transformError: (error) => String(error)
	});
	return body.replace(/<!--.*?-->/gs, '');
}

/** What was drawn, in order. */
function partsOf(body: string) {
	const names: Record<string, string> = {
		'Less weight': 'weight-stepper',
		'Fewer reps': 'rep-stepper',
		'Fewer partials': 'extra-reps'
	};
	return body
		.split('class="part')
		.slice(1)
		.map((part) => {
			const guidance = part.match(/class="panel (last-time|warmup-list|timer|cue|up-next)\b/);
			if (guidance) return guidance[1];
			if (/class="target/.test(part)) return 'target';
			const label = Object.keys(names).find((name) => part.includes(`aria-label="${name}"`));
			return label ? names[label] : 'done-button';
		});
}

/** Each field's label and value. */
const fieldsIn = (body: string) =>
	[...body.matchAll(/<label for="([^"]+)"[^>]*>([^<]+)</g)].map(([, id, label]) => {
		const input = body.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))![0];
		return [label, input.match(/ value="([^"]*)"/)?.[1] ?? ''];
	});

const ALL = [
	{ component: 'target' },
	{ component: 'weight-stepper' },
	{ component: 'rep-stepper' },
	{ component: 'extra-reps' },
	{ component: 'done-button' }
];
const ALL_NAMES = ALL.map(({ component }) => component);

const originalComponents = { ...drawableComponents };
afterEach(() => {
	Object.assign(drawableComponents, originalComponents);
});

describe('drawing a setup', () => {
	test("the components are drawn in the setup's order", () => {
		expect(partsOf(draw(ALL))).toEqual(ALL_NAMES);
		expect(partsOf(draw(ALL.toReversed()))).toEqual(ALL_NAMES.toReversed());
	});

	test.each([
		[
			'default',
			defaultSetup,
			'target last-time warmup-list cue weight-stepper rep-stepper timer up-next done-button'
		],
		[
			'Heavy Duty',
			heavyDutyExampleSetup,
			'target last-time warmup-list cue rep-stepper extra-reps timer done-button'
		],
		[
			'5x5',
			fiveByFiveExampleSetup,
			'cue weight-stepper rep-stepper done-button timer last-time warmup-list up-next'
		]
	])('every component in the %s setup draws', (_, setup, parts) => {
		expect(partsOf(draw(setup.screens.workout))).toEqual(parts.split(' '));
	});

	test.each(['target', 'weight-stepper', 'rep-stepper', 'done-button'])(
		'%s takes its size and colour from the setup',
		(component) => {
			const styleOf = (options: object) =>
				draw([{ component, ...options }, ...ALL]).match(/class="part[^>]*>/)![0];

			expect(styleOf({})).toContain('var(--workout-medium-control)');
			expect(styleOf({ size: 'large' })).toContain('var(--workout-large-control)');
			expect(styleOf({ colour: 'accent' })).toContain('--part-surface: var(--color-tint)');
		}
	);

	test('extra reps can be hidden', () => {
		const entries = [...ALL.slice(0, 3), { component: 'extra-reps', shown: false }, ALL[4]];

		expect(partsOf(draw(entries))).not.toContain('extra-reps');
	});

	test('the done button goes to the top or bottom wherever it is listed', () => {
		const withDone = (position: string) => [ALL[1], { component: 'done-button', position }, ALL[2]];

		expect(partsOf(draw(withDone('top')))[0]).toBe('done-button');
		expect(partsOf(draw(withDone('inline')))[1]).toBe('done-button');
		expect(partsOf(draw(withDone('bottom')))[2]).toBe('done-button');
	});
});

describe('values', () => {
	test('every number comes from the caller', () => {
		expect(fieldsIn(draw(ALL))).toEqual([
			['Weight', '82.5'],
			['Reps', '7'],
			['Partials', '2'],
			['Rest-pause reps', '3']
		]);
	});

	test('the target uses the wording, as text', () => {
		const wording = '<b>Beat</b> {weight} x {aimReps} on {exercise}';
		const body = draw([{ component: 'target', wording }, ALL[1]]);

		expect(body).toMatch(/&lt;b(>|&gt;)Beat&lt;\/b(>|&gt;) 80 kg x 8 on Bench press/);
		expect(body).not.toContain('<b>');
	});

	test('a weight in lb is shown as it was given', () => {
		expect(draw(ALL, { unit: 'lb', targetWeight: 182.5 })).toContain('182.5 lb x 8');
	});
});

describe('changing the weight from the target', () => {
	const withoutStepper = [{ component: 'target' }, ALL[2], ALL[4]];
	const targetButton = (body: string) => body.match(/<button[^>]*class="target.*?<\/button>/s)?.[0];

	test('the target is plain text beside a weight stepper', () => {
		expect(targetButton(draw(ALL))).toBeUndefined();
		expect(draw(ALL)).toContain('80 kg x 8');
	});

	test('without one it is a button that shows the weight to be logged', () => {
		const button = targetButton(draw(withoutStepper))!;

		expect(button).toContain('82.5 kg x 8');
		expect(button).toContain('Change weight');
		expect(button).toContain('aria-expanded="false"');
	});

	test('it shows the weight even when the wording leaves it out', () => {
		const body = draw([{ component: 'target', wording: 'Go for {aimReps}' }]);

		expect(targetButton(body)).toMatch(/Go for 8.*82\.5 kg/s);
	});

	test('with no weight yet it is open, ready for a starting weight', () => {
		const button = targetButton(draw(withoutStepper, { weight: null, targetWeight: null }))!;

		expect(button).toContain('Enter a starting weight');
		expect(button).toContain('aria-expanded="true"');
	});
});

test('the weight stepper works with no weight yet', () => {
	const body = draw(ALL, { weight: null, targetWeight: null, nextWeightDown: null });

	expect(fieldsIn(body)[0]).toEqual(['Weight', '']);
	expect(body).toMatch(/aria-label="Less weight" aria-disabled="true"/);
	expect(body).toMatch(/aria-label="More weight" aria-disabled="false"/);
	expect(body).not.toContain('aria-invalid');
});

describe('the load picture', () => {
	/** What was drawn, in order, with the picture among the parts. */
	const layoutOf = (body: string) =>
		[...body.matchAll(/class="(load-band|part)\b/g)].map(([, name]) => name);

	/** The HTML of the part straight after the picture. */
	const partUnderPicture = (body: string) =>
		body.split('class="load-band')[1].split('class="part')[1];

	test('is drawn once, directly above the first weight stepper', () => {
		const body = draw([ALL[0], ALL[2], ALL[1], ALL[1], ALL[4]]);

		expect(layoutOf(body)).toEqual(['part', 'part', 'load-band', 'part', 'part', 'part']);
		expect(partUnderPicture(body)).toContain('aria-label="Less weight"');
	});

	test.each([
		['closed', {}],
		['open', { weight: null }]
	])('without a stepper, is above the first target, %s or not', (_, changed) => {
		const load = values.load;

		const body = draw([ALL[2], ALL[0], { component: 'target', size: 'large' }, ALL[4]], {
			...changed,
			load
		});

		expect(layoutOf(body)).toEqual(['part', 'load-band', 'part', 'part', 'part']);
		expect(partUnderPicture(body)).toContain('class="target');
	});

	test('comes with a weight stepper the renderer adds', () => {
		const body = draw([ALL[2], ALL[4]]);

		expect(layoutOf(body)).toEqual(['load-band', 'part', 'part', 'part']);
		expect(partUnderPicture(body)).toContain('aria-label="Less weight"');
	});

	test.each(['target', 'weight-stepper'] as const)(
		'comes with what replaces a %s that throws',
		(name) => {
			const original = drawableComponents[name] as Component<WorkoutComponentProps>;
			const broken: typeof original = (renderer, props) => {
				if ('size' in props.options) throw new Error('Broken');
				return original(renderer, props);
			};
			Object.assign(drawableComponents, { [name]: broken });

			const body = draw([{ component: name, size: 'large' }, ALL[2], ALL[4]]);

			expect(layoutOf(body)).toEqual(['load-band', 'part', 'part', 'part']);
			expect(partUnderPicture(body)).toContain('aria-label="Less weight"');
		}
	);

	test.each([
		['a barbell', values.load, /25 \+ 5 \+ 1\.25 each side/],
		['a dumbbell', { equipment: 'dumbbell', weightKg: 26 }, /26 kg in each hand/],
		['a stack', { equipment: 'cable', weightKg: 30, weightsKg: [10, 20, 30] }, /Pin at 30 kg/],
		['bodyweight', { equipment: 'bodyweight', weightKg: 0 }, /Bodyweight/],
		[
			'a weight the plates cannot make',
			{ equipment: 'barbell', weightKg: 81, platesPerSide: { cannotBeMade: true } },
			/Your plates can(&#39;|')t make 81 kg/
		]
	] as const)('shows %s', (_, load, caption) => {
		const body = draw(ALL, { load });

		expect(body.split('class="load-band')[1].split('class="part')[0]).toMatch(caption);
	});

	test('is left out, band and all, with nothing to show', () => {
		expect(draw(ALL, { weight: null, load: null })).not.toContain('load-band');
	});
});

describe('a broken setup', () => {
	const NEEDED = ['weight-stepper', 'rep-stepper', 'done-button'];

	test.each([
		['missing', undefined],
		['null', null],
		['empty', []],
		['not a list', { component: 'target' }],
		['a list of nonsense', [null, 'target', 4, [], {}]]
	])('a list that is %s still gives every control needed to log a set', (_, workout) => {
		expect(partsOf(draw(workout))).toEqual(NEEDED);
	});

	test('an unknown component is skipped', () => {
		expect(partsOf(draw([{ component: 'confetti' }, ...ALL]))).toEqual(ALL_NAMES);
	});

	test('a component with a bad option is skipped', () => {
		const body = draw([{ component: 'target', size: 'huge' }, ...ALL.slice(1)]);

		expect(partsOf(body)).toEqual(ALL_NAMES.slice(1));
	});

	test('a needed control with a bad option is replaced by its default form', () => {
		const body = draw([ALL[1], { component: 'rep-stepper', size: 'huge' }, ALL[4]]);

		expect(partsOf(body)).toEqual(NEEDED);
		expect(body).not.toContain('huge');
	});

	/** Makes a component throw when it's drawn large, and work as usual otherwise. */
	function throwWhenLarge(name: 'target' | 'rep-stepper' | 'weight-stepper') {
		const original = drawableComponents[name] as Component<WorkoutComponentProps>;
		const broken: typeof original = (renderer, props) => {
			if ('size' in props.options && props.options.size === 'large') {
				throw new Error('Broken');
			}
			return original(renderer, props);
		};
		Object.assign(drawableComponents, { [name]: broken });
	}

	test('a component that throws is skipped, and the rest draw', () => {
		throwWhenLarge('target');

		const body = draw([{ component: 'target', size: 'large' }, ...ALL.slice(1)]);

		expect(partsOf(body)).toEqual(ALL_NAMES.slice(1));
	});

	test.each(['rep-stepper', 'weight-stepper'] as const)(
		'a needed %s that throws is replaced where it was',
		(name) => {
			throwWhenLarge(name);
			const entries = ALL.map((entry) =>
				entry.component === name ? { ...entry, size: 'large' } : entry
			);

			const body = draw(entries);

			expect(partsOf(body)).toEqual(ALL_NAMES);
			expect(body).not.toContain('--workout-large');
		}
	);

	test('a target that throws while it is the way to enter weight becomes a weight stepper', () => {
		throwWhenLarge('target');

		const body = draw([{ component: 'target', size: 'large' }, ALL[2], ALL[4]]);

		expect(partsOf(body)).toEqual(NEEDED);
	});
});

test('every button has a name, and every field a label', () => {
	const body = draw(ALL);
	const unnamedButtons = body
		.match(/<button.*?<\/button>/gs)!
		.filter((button) => !button.includes('aria-label="') && !button.replace(/<[^>]*>/g, '').trim());

	expect(unnamedButtons).toEqual([]);
	expect(fieldsIn(body)).toHaveLength(body.match(/<input/g)!.length);
});

test('the components never fetch, save, read the device or import server code', () => {
	const folder = 'src/lib/workout/components';
	const files = readdirSync(folder).filter(
		(file) => /\.(svelte|ts)$/.test(file) && !file.endsWith('.test.ts')
	);
	const reachesOutside =
		/\bfetch\(|localStorage|sessionStorage|indexedDB|document\.cookie|XMLHttpRequest|WebSocket|lib\/server|\{@html/;

	expect(files.length).toBeGreaterThan(0);
	expect(
		files.filter((file) => reachesOutside.test(readFileSync(`${folder}/${file}`, 'utf8')))
	).toEqual([]);
});
