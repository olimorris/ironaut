import { describe, expect, test } from 'vitest';
import { toPastSessions, type SessionWithSets, type WorkoutSet } from '#lib/history/index.ts';
import { nextTarget } from '#lib/rules/index.ts';
import type { ProgressionRule } from '#lib/setup/index.ts';
import { pickEquipment } from '#lib/workout/equipment.ts';
import { nextDay, UNPLANNED_WORKOUT_DAY } from '#lib/workout/rotation.ts';
import { neededHistory } from './needed-history.ts';

const EXERCISES = ['bench', 'row', 'squat', 'rare'];
const EQUIPMENT = ['bar', 'machine'];
const POSITIONS = [1, 2, 3];
const ROTATION = ['push', 'pull', 'push', 'legs'];
const DAY_MS = 24 * 60 * 60 * 1000;

/** The same numbers from 0 to 1 every time, so that a failure can be repeated. */
function repeatableRandom(seed: number) {
	let state = seed;
	return () => {
		state = (state * 48271) % 2147483647;
		return state / 2147483647;
	};
}

function session(number: number, sets: Partial<WorkoutSet>[], setupDay = 'push'): SessionWithSets {
	const startedAt = new Date(Date.UTC(2024, 0, 1) + number * DAY_MS).toISOString();
	return {
		id: `session-${number}`,
		date: startedAt.slice(0, 10),
		startedAt,
		setupDay,
		sets: sets.map((change, index) => ({
			id: `set-${number}-${index}`,
			sessionId: `session-${number}`,
			exercise: 'bench',
			equipment: 'bar',
			position: 1,
			weightKg: 60,
			fullReps: 8,
			partialReps: 0,
			restPauseReps: 0,
			isWarmup: false,
			reachedFailure: false,
			setupRevision: 1,
			completedAt: startedAt,
			...change
		}))
	};
}

/** Long runs at one weight and long runs of declines, among other exercises, places and equipment. */
function madeUpHistory(seed: number): SessionWithSets[] {
	const random = repeatableRandom(seed);
	const pick = <T>(choices: readonly T[]) => choices[Math.floor(random() * choices.length)];
	return Array.from({ length: 200 }, (_, number) => {
		const sets = Array.from({ length: Math.floor(random() * 5) }, () => ({
			exercise: random() < 0.01 ? 'rare' : pick(EXERCISES.slice(0, 3)),
			equipment: random() < 0.9 ? 'bar' : 'machine',
			position: random() < 0.85 ? 1 : pick(POSITIONS),
			weightKg: random() < 0.97 ? 60 : pick([50, 70]),
			// Falls for up to 40 sessions at a time.
			fullReps: 50 - (number % 40),
			isWarmup: random() < 0.1
		}));
		return session(number, sets, pick(ROTATION));
	});
}

/** One rule for each count, so the flag of the target gives the exact count. */
const rulesCounting = (condition: 'declines' | 'sessionsAtWeight'): ProgressionRule[] => [
	...Array.from({ length: 200 }, (_, index) => ({
		when: { [condition]: 200 - index },
		then: { weight: 'hold' as const, flag: String(200 - index) }
	})),
	{ then: { weight: 'hold' } }
];

function targets(history: readonly SessionWithSets[]) {
	const past = toPastSessions(history);
	return EXERCISES.flatMap((exercise) =>
		EQUIPMENT.flatMap((equipment) =>
			[...POSITIONS, 9].flatMap((position) =>
				(['declines', 'sessionsAtWeight'] as const).map((condition) =>
					nextTarget({
						exercise: { exercise, sets: 1, repRange: [6, 10] },
						rules: rulesCounting(condition),
						equipment,
						position,
						history: past,
						availableWeightsKg: [50, 60, 70]
					})
				)
			)
		)
	);
}

test.each([1, 2, 3, 4, 5, 6, 7, 8])(
	'gives the same targets, equipment and next day as all of it (%i)',
	(seed) => {
		const history = madeUpHistory(seed);
		const needed = neededHistory(history, ROTATION.length);
		expect(needed.length).toBeLessThan(history.length);

		expect(targets(needed)).toEqual(targets(history));
		const owned = EQUIPMENT.map((id) => ({
			id,
			name: id,
			type: 'barbell' as const,
			weights: { listKg: [60] }
		}));
		for (const id of EXERCISES) {
			const pick = (from: readonly SessionWithSets[]) => pickEquipment({ id }, owned, from).id;
			expect(pick(needed), id).toBe(pick(history));
		}
		const daysDone = (from: readonly SessionWithSets[]) =>
			from.filter(({ sets }) => sets.length > 0).map(({ setupDay }) => setupDay);
		expect(nextDay({ rotation: ROTATION }, daysDone(needed))).toBe(
			nextDay({ rotation: ROTATION }, daysDone(history))
		);
	}
);

describe('what is kept', () => {
	/** A different weight each time, so that no count goes back far. */
	const changing = (number: number) => session(number, [{ weightKg: 40 + (number % 2) * 5 }]);

	test('an exercise last done long ago stays, and most of a long history goes', () => {
		const old = session(0, [{ exercise: 'rare' }]);
		const recent = Array.from({ length: 300 }, (_, index) => changing(index + 1));
		const needed = neededHistory([old, ...recent], 3);

		expect(needed[0]).toEqual(old);
		expect(needed).toHaveLength(31);
	});

	test('the last session of each day stays, however long ago it was', () => {
		const legs = [0, 1].map((number) => session(number, [{ weightKg: 60 + number }], 'legs'));
		const recent = Array.from({ length: 300 }, (_, index) => changing(index + 2));

		const needed = neededHistory([...legs, ...recent], 3);

		expect(needed.filter(({ setupDay }) => setupDay === 'legs')).toEqual([legs[1]]);
	});

	test('a rotation longer than usual is covered', () => {
		const history = Array.from({ length: 300 }, (_, index) => changing(index));
		expect(neededHistory(history, 50)).toHaveLength(50);
	});

	test('the next day is the same after many unplanned workouts', () => {
		const rotation = ['push', 'pull', 'push', 'legs'];
		const days = ['legs', 'push', 'pull', 'push', ...Array(60).fill(UNPLANNED_WORKOUT_DAY)];
		const history = days.map((day, index) => session(index, [{ weightKg: 40 + (index % 2) }], day));
		const daysDone = (from: readonly SessionWithSets[]) => from.map(({ setupDay }) => setupDay);

		const needed = neededHistory(history, rotation.length);

		expect(needed.length).toBeLessThan(history.length);
		expect(nextDay({ rotation }, daysDone(history))).toBe('legs');
		expect(nextDay({ rotation }, daysDone(needed))).toBe('legs');
	});

	test('sessions without sets are left out', () => {
		expect(neededHistory([session(1, [])], 3)).toEqual([]);
	});
});
