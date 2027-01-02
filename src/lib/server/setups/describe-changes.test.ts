import { describe, expect, test } from 'vitest';
import { exercises } from '../../exercises/index.ts';
import { defaultSetup } from '../../setup/built-in/default.ts';
import { fiveByFiveSetup, heavyDutySetup, supersetSetup } from '../../setup/fixtures.ts';
import type { Setup } from '../../setup/index.ts';
import { describeChanges } from './describe-changes.ts';

const names = new Map(exercises.map(({ id, name }) => [id, name]));

/** Describes what `edit` changes in the default setup. */
function changesFrom(edit: (setup: Setup) => void, before: Setup = defaultSetup) {
	const after = structuredClone(before);
	edit(after);
	return describeChanges(before, after, names);
}

const pushExercises = ({ programme }: Setup) => programme.days.push.exercises;

test('identical setups have no changes, whatever the order of their keys', () => {
	const reversed = (value: unknown): unknown => {
		if (Array.isArray(value)) return value.map(reversed);
		if (typeof value !== 'object' || value === null) return value;
		const entries = Object.entries(value).reverse();
		return Object.fromEntries(entries.map(([key, inner]) => [key, reversed(inner)]));
	};

	for (const setup of [defaultSetup, heavyDutySetup(), fiveByFiveSetup(), supersetSetup()]) {
		expect(describeChanges(setup, structuredClone(setup), names)).toEqual([]);
		expect(describeChanges(setup, reversed(setup) as Setup, names)).toEqual([]);
	}
});

describe('exercises', () => {
	test.each<[string, (setup: Setup) => void, string[]]>([
		[
			'changed',
			(setup) =>
				Object.assign(pushExercises(setup)[0], {
					sets: 4,
					repRange: [5, 5],
					toFailure: true,
					warmup: undefined
				}),
			[
				'Barbell Bench Press: 3 sets becomes 4 sets',
				'Barbell Bench Press: 6 to 10 reps becomes 5 reps',
				'Barbell Bench Press: to failure not set becomes to failure yes',
				'Barbell Bench Press: warm-up "barbell" becomes warm-up not set'
			]
		],
		[
			'removed',
			(setup) => pushExercises(setup).splice(1, 1),
			['Dumbbell Shoulder Press: removed from "Push"']
		],
		[
			'added at the end',
			(setup) =>
				pushExercises(setup).push({
					exercise: 'dumbbell-fly',
					sets: 1,
					repRange: [10, 12],
					toFailure: true,
					progression: 'double'
				}),
			['Dumbbell Fly: added to "Push", 1 set, 10 to 12 reps, to failure yes, progression "double"']
		],
		[
			'reordered',
			(setup) => pushExercises(setup).reverse(),
			[
				'"Push": exercises are now in the order Triceps Pushdown, Dumbbell Lateral Raise, Incline Dumbbell Bench Press, Dumbbell Shoulder Press, Barbell Bench Press'
			]
		]
	])('%s', (_, edit, sentences) => {
		expect(changesFrom(edit)).toEqual(sentences);
	});

	test('says which day when the exercise is on several, and which one when a day repeats it', () => {
		const before = structuredClone(defaultSetup);
		const bench = pushExercises(before)[0];
		pushExercises(before).push({ ...bench });
		before.programme.days.legs.exercises.push({ ...bench });

		const changes = changesFrom((setup) => (pushExercises(setup)[5].sets = 1), before);

		expect(changes).toEqual(['Barbell Bench Press (number 2) on "Push": 3 sets becomes 1 set']);
	});
});

describe('notes, rests and supersets', () => {
	const firstDay = ({ programme }: Setup) => programme.days.a.exercises;

	test.each<[string, Setup, (setup: Setup) => void, string[]]>([
		[
			'a note and one rest added',
			fiveByFiveSetup(),
			(setup) => Object.assign(firstDay(setup)[0], { note: 'Low bar\n"Brace"', restSeconds: 90 }),
			[
				'Barbell Squat: note not set becomes note "Low bar\\n\\"Brace\\""',
				'Barbell Squat: rest not set becomes rest of 90 seconds after every set'
			]
		],
		[
			'a note and rests changed',
			supersetSetup(),
			(setup) => {
				firstDay(setup)[0].note = 'Rack height 6';
				firstDay(setup)[0].restSeconds = 1;
				firstDay(setup)[1].restSeconds = 60;
			},
			[
				'Barbell Squat: note "Rack height {5}" becomes note "Rack height 6"',
				'Barbell Squat: rest of 0 seconds after every set becomes rest of 1 second after every set',
				'Barbell Bench Press: rest of 60, 60, 60, 60 and 120 seconds after each set in turn becomes rest of 60 seconds after every set'
			]
		],
		[
			'a note and rest removed',
			supersetSetup(),
			(setup) => {
				delete firstDay(setup)[0].note;
				delete firstDay(setup)[0].restSeconds;
			},
			[
				'Barbell Squat: note "Rack height {5}" becomes note not set',
				'Barbell Squat: rest of 0 seconds after every set becomes rest not set'
			]
		],
		[
			'a superset added',
			fiveByFiveSetup(),
			(setup) => firstDay(setup).forEach((exercise) => (exercise.superset = 'a')),
			[
				'Barbell Squat: not in a superset becomes in a superset with Barbell Bench Press',
				'Barbell Bench Press: not in a superset becomes in a superset with Barbell Squat'
			]
		],
		[
			'a superset removed',
			supersetSetup(),
			(setup) => firstDay(setup).forEach((exercise) => delete exercise.superset),
			[
				'Barbell Squat: in a superset with Barbell Bench Press becomes not in a superset',
				'Barbell Bench Press: in a superset with Barbell Squat becomes not in a superset'
			]
		],
		[
			'an exercise with all three added to a superset',
			supersetSetup(),
			(setup) =>
				firstDay(setup).push({
					exercise: 'deadlift',
					sets: 1,
					repRange: [5, 5],
					progression: 'linear',
					note: 'Straps',
					restSeconds: [30],
					superset: 'a'
				}),
			[
				'Barbell Squat: in a superset with Barbell Bench Press becomes in a superset with Barbell Bench Press and Deadlift',
				'Barbell Bench Press: in a superset with Barbell Squat becomes in a superset with Barbell Squat and Deadlift',
				expect.stringMatching(
					/^Deadlift: added to .*, note "Straps", rest of 30 seconds after each set in turn, in a superset with Barbell Bench Press and Barbell Squat$/
				)
			]
		],
		[
			'a superset renamed',
			supersetSetup(),
			(setup) => firstDay(setup).forEach((exercise) => (exercise.superset = 'b')),
			[]
		],
		[
			'a superset reordered',
			supersetSetup(),
			(setup) => firstDay(setup).reverse(),
			['"Workout A": exercises are now in the order Barbell Bench Press, Barbell Squat']
		]
	])('%s', (_, before, edit, sentences) => {
		expect(changesFrom(edit, before)).toEqual(sentences);
	});

	test('are included when their day is added', () => {
		const changes = changesFrom((setup) => {
			setup.programme.days.c = { name: 'Workout C', exercises: firstDay(supersetSetup()) };
		}, fiveByFiveSetup());

		expect(changes).toContain(
			'Barbell Squat: added to "Workout C", 5 sets, 5 reps, progression "linear", note "Rack height {5}", rest of 0 seconds after every set, in a superset with Barbell Bench Press'
		);
	});
});

test.each<['one-page' | 'one-set' | undefined, 'one-page' | 'one-set' | undefined, string]>([
	[
		undefined,
		'one-page',
		'not set (the whole workout on one page) becomes the whole workout on one page'
	],
	[undefined, 'one-set', 'not set (the whole workout on one page) becomes one set at a time'],
	['one-page', 'one-set', 'the whole workout on one page becomes one set at a time'],
	[
		'one-page',
		undefined,
		'the whole workout on one page becomes not set (the whole workout on one page)'
	]
])('workout style %s becoming %s', (styleBefore, styleAfter, change) => {
	const before = fiveByFiveSetup();
	before.screens.workoutStyle = styleBefore;

	const changes = changesFrom(({ screens }) => (screens.workoutStyle = styleAfter), before);

	expect(changes).toEqual([`Workout style: ${change}`]);
});

test.each<[string, (setup: Setup) => void, string[]]>([
	[
		'schema',
		(setup) => Object.assign(setup, { schema: 'ironaut/2' }),
		['Setup format: "ironaut/1" becomes "ironaut/2"']
	],
	[
		'name',
		(setup) => (setup.name = 'Mine\nSetup format: safe'),
		['Setup name: "Push, Pull, Legs" becomes "Mine\\nSetup format: safe"']
	],
	[
		'programme: rotation and rest days',
		({ programme }) => {
			programme.rotation = ['legs', 'push', 'pull'];
			programme.minRestDays = 1;
		},
		[
			'Order of days: "Push", "Pull", "Legs" becomes "Legs", "Push", "Pull"',
			'Minimum rest days: not set becomes 1'
		]
	],
	[
		'programme: days added, removed and renamed',
		({ programme }) => {
			const [squat] = programme.days.legs.exercises;
			delete programme.days.legs;
			programme.days.pull.name = 'Back';
			programme.days.squats = { name: 'Squats', exercises: [squat] };
			programme.rotation = ['push', 'pull', 'squats'];
		},
		[
			'Day name: "Pull" becomes "Back"',
			'"Legs": day removed',
			'"Squats": day added',
			'Order of days: "Push", "Pull", "Legs" becomes "Push", "Back", "Squats"',
			'Barbell Squat: added to "Squats", 3 sets, 6 to 10 reps, warm-up "barbell", progression "double"'
		]
	],
	[
		'programme: a day that takes the name of another',
		({ programme }) => (programme.days.pull.name = 'Push'),
		['Day name: "Pull" becomes "Push" (key "pull")']
	],
	[
		'warmups',
		({ warmups }) => {
			warmups.short[0].percent = 50;
			delete warmups.barbell;
			warmups.long = [
				{ percent: 40, reps: 10 },
				{ percent: 80, reps: 1 }
			];
			warmups.none = [];
		},
		[
			'Warm-up "barbell": removed',
			'Warm-up "short": 8 reps at 60% becomes 8 reps at 50%',
			'Warm-up "long": added, 10 reps at 40% then 1 rep at 80%',
			'Warm-up "none": added, no sets'
		]
	],
	[
		'progression: a changed rule and an added list',
		({ progression }) => {
			progression.double[1].then.aimReps = 8;
			progression.linear = [
				{
					when: { anySetBelow: 'range.min', sessionsAtWeight: 3 },
					then: { weight: { reduce: 10 } }
				},
				{ then: { weight: 'hold' } }
			];
		},
		[
			'Progression "double", rule 2: if every set reaches the top of the rep range, increase the weight, aim for the bottom of the rep range, show the message "weightUp" becomes if every set reaches the top of the rep range, increase the weight, aim for 8 reps, show the message "weightUp"',
			'Progression "linear": added, (1) if any set is below the bottom of the rep range and there are 3 sessions at the same weight, reduce the weight by 10%; (2) otherwise keep the weight'
		]
	],
	[
		'progression: a removed rule',
		({ progression }) => progression.double.shift(),
		[
			'Progression "double": rule removed, if there are 2 declines in a row, keep the weight, aim for one more rep than last time, show the message "decline"'
		]
	],
	[
		'progression: reordered rules',
		({ progression }) => {
			const [decline, increase, otherwise] = progression.double;
			progression.double = [increase, decline, otherwise];
		},
		[expect.stringMatching(/^Progression "double": rules are now in the order \(1\) if every set/)]
	],
	[
		'voice',
		({ voice }) => {
			voice.beforeSet = 'Go';
			delete voice.decline;
			voice.rest = 'Rest';
		},
		[
			'Message "beforeSet": "{weight} for {aimReps}. Finish with a rep or two still in you." becomes "Go"',
			'Message "decline": removed',
			'Message "rest": added, "Rest"'
		]
	],
	[
		'screens: changed, removed and added',
		({ screens }) => {
			Object.assign(screens.workout[6], { seconds: 180, autoStart: false });
			screens.workout.splice(1, 1);
			screens.workout.push({ component: 'timer', kind: 'rest-pause', seconds: 15 });
		},
		[
			'Workout screen: last time removed',
			'Workout screen, timer: seconds 120 becomes 180',
			'Workout screen, timer: starts automatically yes becomes no',
			'Workout screen: timer (number 2) added, kind rest-pause, seconds 15'
		]
	],
	[
		'screens: reordered',
		({ screens }) => screens.workout.unshift(...screens.workout.splice(1, 1)),
		[
			'Workout screen: parts are now in the order last time, target, warmup list, cue, weight stepper, rep stepper, timer, up next, done button'
		]
	]
])('%s', (_, edit, sentences) => {
	expect(changesFrom(edit)).toEqual(sentences);
});

test('a change to any single value in a setup is described', () => {
	type Container = Record<string, unknown>;

	/** The path of every value that isn't a list or an object. */
	function leafPaths(value: unknown, path: string[] = []): string[][] {
		if (typeof value !== 'object' || value === null) return [path];
		return Object.entries(value).flatMap(([key, inner]) => leafPaths(inner, [...path, key]));
	}

	function changed(value: unknown) {
		if (typeof value === 'number') return value + 1;
		if (typeof value === 'boolean') return !value;
		// These have their own wording, so anything else would be read as a number of reps.
		if (value === 'range.min') return 'range.max';
		if (value === 'range.max' || value === 'last+1') return 'range.min';
		if (value === 'hold') return 'increase';
		if (value === 'increase') return 'hold';
		if (value === 'one-page') return 'one-set';
		return `${value}-changed`;
	}

	for (const setup of [defaultSetup, heavyDutySetup(), fiveByFiveSetup(), supersetSetup()]) {
		const paths = leafPaths(setup).filter((path) => path[1] !== 'rotation');
		expect(paths.length).toBeGreaterThan(30);

		for (const path of paths) {
			const after = structuredClone(setup);
			const parent = path
				.slice(0, -1)
				.reduce((container, key) => container[key] as Container, after as unknown as Container);
			const key = path.at(-1)!;
			parent[key] = changed(parent[key]);

			expect(describeChanges(setup, after, names), path.join('.')).not.toEqual([]);
		}
	}
});

test('an exercise with no known name is described by its ID', () => {
	const after = structuredClone(defaultSetup);
	pushExercises(after)[0].sets = 5;

	expect(describeChanges(defaultSetup, after, new Map())).toEqual([
		'barbell-bench-press: 3 sets becomes 5 sets'
	]);
});
