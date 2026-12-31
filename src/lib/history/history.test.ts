import { describe, expect, test } from 'vitest';
import { nextTarget, type NextTargetInput } from '../rules';
import { readHistoryFilter, toPastSessions, type SessionWithSets, type WorkoutSet } from './index';

let setsMade = 0;

const workingSet = (changes: Partial<WorkoutSet> = {}): WorkoutSet => ({
	id: `set-${++setsMade}`,
	sessionId: 'made-up-session',
	exercise: 'bench-press',
	equipment: 'home-barbell',
	position: 1,
	weightKg: 60,
	fullReps: 8,
	partialReps: 0,
	restPauseReps: 0,
	isWarmup: false,
	reachedFailure: false,
	setupRevision: 1,
	completedAt: '2026-12-01T18:05:00.000Z',
	...changes
});

const sessionOn = (date: string, ...sets: WorkoutSet[]): SessionWithSets => ({
	id: `session-${date}`,
	date,
	startedAt: `${date}T18:00:00.000Z`,
	setupDay: 'push',
	sets
});

/** One set of 8 to 10 reps. Going up needs 10, and two declines in a row take off 10%. */
function targetAfter(sessions: SessionWithSets[], changes: Partial<NextTargetInput> = {}) {
	return nextTarget({
		exercise: { exercise: 'bench-press', sets: 1, repRange: [8, 10] },
		rules: [
			{ when: { allSetsAtLeast: 10 }, then: { weight: 'increase', aimReps: 8 } },
			{ when: { declines: 2 }, then: { weight: { reduce: 10 }, aimReps: 8 } },
			{ then: { weight: 'hold', aimReps: 'last+1' } }
		],
		equipment: 'home-barbell',
		position: 1,
		availableWeightsKg: [50, 52.5, 55, 57.5, 60, 62.5, 65],
		history: toPastSessions(sessions),
		...changes
	});
}

const target = (weightKg: number, aimReps: number) => ({ kind: 'target', weightKg, aimReps });

describe('history given to the rule engine', () => {
	test('full reps count', () => {
		expect(targetAfter([sessionOn('2026-12-01', workingSet({ fullReps: 10 }))])).toEqual(
			target(62.5, 8)
		);
	});

	test('partials and rest-pause reps never count as full reps', () => {
		const set = workingSet({ fullReps: 8, partialReps: 5, restPauseReps: 6 });

		expect(targetAfter([sessionOn('2026-12-01', set)])).toEqual(target(60, 9));
	});

	test('warm-ups never count, even when heavier or for more reps', () => {
		const warmup = workingSet({ isWarmup: true, weightKg: 65, fullReps: 10 });

		expect(targetAfter([sessionOn('2026-12-01', warmup)])).toEqual({
			kind: 'startingWeightNeeded'
		});
		expect(targetAfter([sessionOn('2026-12-01', warmup, workingSet())])).toEqual(target(60, 9));
	});

	test('sets of another exercise or on other equipment are not compared', () => {
		const sets = [workingSet({ exercise: 'squat' }), workingSet({ equipment: 'gym-barbell' })];

		expect(targetAfter([sessionOn('2026-12-01', ...sets)])).toEqual({
			kind: 'startingWeightNeeded'
		});
		expect(targetAfter([sessionOn('2026-12-01', ...sets)], { equipment: 'gym-barbell' })).toEqual(
			target(60, 9)
		);
	});

	test('only sessions with the exercise in the same place count as declines', () => {
		const declining = (lastPosition: number) => [
			sessionOn('2026-12-01', workingSet({ fullReps: 9 })),
			sessionOn('2026-12-04', workingSet({ fullReps: 8 })),
			sessionOn('2026-12-07', workingSet({ fullReps: 7, position: lastPosition }))
		];

		expect(targetAfter(declining(1))).toEqual(target(52.5, 8));
		expect(targetAfter(declining(4))).toEqual(target(60, 8));
	});

	test('sessions in any order are put oldest first, without changing the list passed in', () => {
		const older = sessionOn('2026-12-01', workingSet({ weightKg: 50 }));
		const newer = sessionOn('2026-12-04', workingSet({ weightKg: 60 }));
		const newestFirst = [newer, older];

		expect(targetAfter(newestFirst)).toEqual(target(60, 9));
		expect(newestFirst).toEqual([newer, older]);
	});
});

test.each([
	[{}, 'from'],
	[{ from: '2026-12-01' }, 'to'],
	[{ from: '2026-12-01', to: '2026-02-30' }, 'to'],
	[{ from: '2026-12-02', to: '2026-12-01' }, 'to'],
	[{ exercise: '' }, 'exercise'],
	[{ exercise: 'squat', from: '2026-12-01' }, 'exercise'],
	[{ exercise: 'squat', page: '2' }, 'page']
])('the history filter %j is refused, naming %s', (query, field) => {
	expect(readHistoryFilter(query as Record<string, string>)).toEqual({
		problem: { field, message: expect.stringContaining(field) }
	});
});
