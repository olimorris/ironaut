import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { countdownStartedAt, formatCountdown, secondsLeft } from './countdown.ts';
import { setLines } from './last-time-text.ts';
import type { WorkoutChanges, WorkoutValues } from './types.ts';
import WorkoutScreen from './WorkoutScreen.svelte';

const NOW = Date.parse('2026-12-31T12:00:00Z');

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => vi.useRealTimers());

const nothingToShow: WorkoutValues = {
	exercise: 'Bench press',
	unit: 'kg',
	targetWeight: null,
	aimReps: null,
	weight: null,
	load: null,
	nextWeightDown: null,
	nextWeightUp: 20,
	reps: null,
	partials: 0,
	restPauseReps: 0,
	previousSessions: [],
	warmupSets: [],
	cueMessage: null,
	nextExercise: null,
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

/** The HTML of one component, drawn by the screen. Empty when it drew nothing. */
function draw(entry: object, values: Partial<WorkoutValues> = {}) {
	const { body } = render(WorkoutScreen, {
		props: { workout: [entry], values: { ...nothingToShow, ...values }, changes }
	});
	const html = body.replace(/<!--.*?-->/gs, '');
	// The entry's part comes before the controls the screen adds, unless it's one that goes last.
	const firstPart = html.split('class="part')[1];
	return firstPart.includes('aria-label="More weight"') ? '' : firstPart;
}

const textOf = (html: string) =>
	html
		.replace(/^[^>]*>/, '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.replace(/<.*$/, '')
		.trim();

const sessions = [
	{ date: '2026-12-28', sets: [{ weight: 80, reps: 8 }] },
	{ date: '2026-12-21', sets: [{ weight: 77.5, reps: 7 }] },
	{ date: '2026-12-14', sets: [{ weight: 75, reps: 6 }] }
];

describe('last-time', () => {
	test.each([
		[undefined, 1],
		[2, 2],
		[5, 3]
	])('with sessions set to %s it shows %s of them, newest first', (asked, shown) => {
		const text = textOf(
			draw({ component: 'last-time', sessions: asked }, { previousSessions: sessions })
		);

		const lines = ['80 kg x 8', '77.5 kg x 7', '75 kg x 6'];
		expect(lines.filter((line) => text.includes(line))).toEqual(lines.slice(0, shown));
		expect(text).toContain('28 Dec 2026');
	});

	test('sets at one weight share a line, and extra reps stay with their set', () => {
		const sets = [
			{ weight: 180, reps: 8 },
			{ weight: 180, reps: 7, partials: 1 },
			{ weight: 165, reps: 6, restPauseReps: 2, partials: 3 }
		];

		expect(setLines(sets, 'lb')).toEqual([
			'180 lb x 8, 7 + 1 partial',
			'165 lb x 6 + 2 rest-pause + 3 partials'
		]);
	});

	test('with no previous session it says so', () => {
		expect(draw({ component: 'last-time' })).toContain('No previous session on this equipment');
	});
});

describe('warmup-list', () => {
	const warmupSets = [{ weight: 40, reps: 8 }];

	test.each([
		[undefined, false],
		[false, false],
		[true, true]
	])('with open set to %s the list starts open: %s', (open, isOpen) => {
		const html = draw({ component: 'warmup-list', open }, { warmupSets });

		expect(/<details[^>]* open[\s=>]/.test(html)).toBe(isOpen);
		expect(html).toContain('40 kg x 8');
	});

	test('with no warm-up sets it draws nothing', () => {
		expect(draw({ component: 'warmup-list', open: true })).not.toContain('<details');
	});
});

describe('cue', () => {
	test('shows the message as plain text', () => {
		const html = draw({ component: 'cue' }, { cueMessage: '<b>Brace</b>' });

		expect(html).toContain('&lt;b>Brace&lt;/b>');
		expect(html).not.toContain('<b>');
	});

	test.each([null, '', '  '])('with the message %j it draws nothing', (cueMessage) => {
		expect(draw({ component: 'cue' }, { cueMessage })).not.toContain('class="panel cue');
	});
});

describe('up-next', () => {
	test('shows the next exercise', () => {
		expect(draw({ component: 'up-next' }, { nextExercise: 'Lat pulldown' })).toContain(
			'Lat pulldown'
		);
	});

	test('says when there is none', () => {
		expect(draw({ component: 'up-next' })).toContain('This is the last exercise');
	});

	test('draws nothing when the setup hides it', () => {
		const html = draw({ component: 'up-next', shown: false }, { nextExercise: 'Lat pulldown' });

		expect(html).not.toContain('Lat pulldown');
	});
});

describe('timer', () => {
	const rest = { component: 'timer', kind: 'rest', seconds: 180, autoStart: true };

	test('waits at the full length before the first set', () => {
		const text = textOf(draw(rest));

		expect(text).toContain('3:00');
		expect(text).toContain('Start');
	});

	test('counts from the saved set, however long the app was away', () => {
		const text = textOf(draw(rest, { lastSetSavedAt: NOW - 65_000 }));

		expect(text).toContain('1:55');
		expect(text).toContain('Restart');
	});

	test('says when the time is up', () => {
		expect(draw(rest, { lastSetSavedAt: NOW - 3_600_000 })).toMatch(/0:00.*Rest over/s);
	});

	test('without automatic start a saved set leaves it waiting', () => {
		const text = textOf(draw({ ...rest, autoStart: false }, { lastSetSavedAt: NOW - 65_000 }));

		expect(text).toContain('3:00');
		expect(text).not.toContain('Restart');
	});

	test('counts from the press of Start for its own kind only', () => {
		const values = { timerStartPressedAt: { 'rest-pause': NOW - 5_000 } };

		expect(draw({ component: 'timer', kind: 'rest-pause' }, values)).toContain('0:10');
		expect(draw({ component: 'timer' }, values)).toContain('2:00');
	});

	test.each([
		['no press or set', undefined, null, true, null],
		['a set', undefined, 500, true, 500],
		['a press after the set', 900, 500, true, 900],
		['a set after the press', 400, 500, true, 500],
		['a set after the press, without automatic start', 400, 500, false, null],
		['a press before any set', 400, null, false, 400]
	])(
		'with %s it starts at the right time',
		(_, startPressedAt, lastSetSavedAt, autoStart, start) => {
			expect(countdownStartedAt({ startPressedAt, lastSetSavedAt, autoStart })).toBe(start);
		}
	);

	test('seconds round up and stay between zero and the length', () => {
		expect(secondsLeft(NOW, 90, NOW + 1)).toBe(90);
		expect(secondsLeft(NOW, 90, NOW + 89_001)).toBe(1);
		expect(secondsLeft(NOW, 90, NOW + 90_000)).toBe(0);
		expect(secondsLeft(NOW, 90, NOW - 5_000)).toBe(90);
		expect(formatCountdown(605)).toBe('10:05');
	});
});

test.each(['last-time', 'warmup-list', 'timer', 'cue', 'up-next'])(
	'%s takes every colour from the setup',
	(component) => {
		const values = {
			warmupSets: [{ weight: 40, reps: 8 }],
			cueMessage: 'Brace'
		};

		expect(draw({ component, colour: 'accent' }, values)).toContain(
			'--part-surface: var(--color-tint)'
		);
		expect(draw({ component, colour: 'muted' }, values)).toContain(
			'--part-surface: var(--color-bg)'
		);
	}
);
