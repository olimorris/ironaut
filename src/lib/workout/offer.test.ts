import { describe, expect, test } from 'vitest';
import { exercises as EXERCISES } from '#lib/exercises/index.ts';
import type { WorkoutSet } from '#lib/history/index.ts';
import { defaultSetup, validateSetup, type Day, type Setup } from '#lib/setup/index.ts';
import {
	addAsWorkout,
	describeChanges,
	isOutOfDate,
	isSame,
	makeOffer,
	updateWorkout,
	type WorkoutOffer
} from './offer.ts';
import { addSetsTo, newWorkingSet, planDay, planExercise } from './planned-exercises.ts';
import { UNPLANNED_WORKOUT_DAY } from './rotation.ts';
import type { PlannedExercise, PlannedSet } from './storage.ts';

const BENCH = 'barbell-bench-press';
const CURL = 'barbell-curl';
const MACHINE_PRESS = 'machine-chest-press';
const BENCH_NAME = 'Barbell Bench Press';
const CURL_NAME = 'Barbell Curl';
const PRESS_NAME = 'Dumbbell Shoulder Press';

const { push } = defaultSetup.programme.days;

/** The warm-ups and working sets of an exercise in the workout. */
const working = ({ sets }: PlannedExercise) => sets.filter(({ type }) => type !== 'warmup');

/** A workout of a day, which is changed and ticked by these, and then finished. */
function workout({ setup = defaultSetup, day = 'push' }: { setup?: Setup; day?: string } = {}) {
	const exercises = day === UNPLANNED_WORKOUT_DAY ? [] : planDay(setup, day);
	const saved: WorkoutSet[] = [];
	const session = { id: 'session', date: '2026-12-31', startedAt: '', setupDay: day };

	function tick(set: PlannedSet, change: Partial<WorkoutSet> = {}) {
		saved.push({
			id: set.id,
			isWarmup: set.type === 'warmup',
			completedAt: new Date(2026, 11, 31, 12, saved.length).toISOString(),
			weightKg: 60,
			fullReps: 8,
			...change
		} as WorkoutSet);
	}

	return {
		exercises,
		tick,
		/** Ticks this many of the exercise's working sets that aren't ticked yet. */
		tickWorking(exercise: PlannedExercise, count = 100) {
			const left = working(exercise).filter(({ id }) => !saved.some((set) => set.id === id));
			for (const set of left.slice(0, count)) tick(set);
		},
		add(exerciseId: string, sets = 3): PlannedExercise {
			const position = 1 + Math.max(0, ...exercises.map((exercise) => exercise.position));
			const programmed = { ...push.exercises[0], exercise: exerciseId, sets };
			delete programmed.warmup;
			const added = planExercise(setup, programmed, position);
			exercises.push(added);
			return added;
		},
		/** As `OpenWorkout` does it: ticked sets stay with the old exercise. */
		swap(index: number, exercise: string): PlannedExercise {
			const replaced = exercises[index];
			const { position } = replaced;
			const alreadyThere = exercises.find(
				(other) => other.position === position && other.exercise === exercise
			);
			const isTicked = ({ id }: PlannedSet) => saved.some((set) => set.id === id);
			const done = replaced.sets.filter(isTicked);
			const added = { ...replaced, exercise, sets: replaced.sets.filter((set) => !isTicked(set)) };
			const kept = done.length > 0 ? [{ ...replaced, sets: done }] : [];
			if (alreadyThere) {
				alreadyThere.sets.push(...added.sets);
				exercises.splice(index, 1, ...kept);
				return alreadyThere;
			}
			exercises.splice(index, 1, ...kept, added);
			return added;
		},
		finish: () => makeOffer({ session, setup }, exercises, saved, EXERCISES)
	};
}

const changesOf = (offer: WorkoutOffer | undefined) => (offer ? describeChanges(offer) : []);

/** The push day once the offer has been saved. */
function updated(offer: WorkoutOffer, setup: Setup = defaultSetup): Day {
	const { setup: changed } = updateWorkout(offer, setup);
	expect(validateSetup(changed, new Set(EXERCISES.map(({ id }) => id)))).toMatchObject({
		ok: true
	});
	return changed.programme.days.push;
}

describe('what is not a change', () => {
	test('doing it as planned', () => {
		const done = workout();
		for (const exercise of done.exercises) done.tickWorking(exercise);

		expect(done.finish()).toBeUndefined();
	});

	test('sets and exercises that are left unticked', () => {
		const done = workout();
		done.tickWorking(done.exercises[0], 1);

		expect(done.finish()).toBeUndefined();
	});

	test('weights, reps, set type and warm-ups', () => {
		const done = workout();
		const [warmup] = done.exercises[0].sets;
		const [first, second] = working(done.exercises[0]);
		done.tick(warmup, { weightKg: 20 });
		done.tick(first, { weightKg: 100, fullReps: 1 });
		done.tick(second, { reachedFailure: true });
		done.exercises[0].sets.push({ id: 'another warm-up', type: 'warmup' });
		done.tick(done.exercises[0].sets.at(-1)!);

		expect(done.finish()).toBeUndefined();
	});

	test('an added exercise, a swap or an extra set with nothing ticked', () => {
		const done = workout();
		done.tickWorking(done.exercises[0], 2);
		done.exercises[0].sets.push(newWorkingSet(push.exercises[0]));
		done.swap(1, MACHINE_PRESS);
		done.add(CURL);

		expect(done.finish()).toBeUndefined();
	});

	test('changes with no working set ticked', () => {
		const done = workout();
		done.exercises.splice(1, 1);
		done.tick(done.exercises[0].sets[0]);

		expect(done.finish()).toBeUndefined();
	});
});

describe('an update', () => {
	test('adds an exercise with its ticked sets, and keeps the other entries exactly', () => {
		const done = workout();
		done.tickWorking(done.add(CURL), 2);

		const offer = done.finish()!;

		expect(describeChanges(offer)).toEqual([`Add ${CURL_NAME}, 2 sets`]);
		const { exercises } = updated(offer);
		expect(exercises.slice(0, -1)).toEqual(push.exercises);
		expect(exercises.at(-1)).toMatchObject({ exercise: CURL, sets: 2 });
		expect(exercises.at(-1)).not.toHaveProperty('superset');
	});

	test('removes an exercise', () => {
		const done = workout();
		done.tickWorking(done.exercises[0]);
		done.exercises.splice(1, 1);

		const offer = done.finish()!;

		expect(describeChanges(offer)).toEqual([`Remove ${PRESS_NAME}`]);
		expect(updated(offer).exercises).toEqual(push.exercises.toSpliced(1, 1));
	});

	test('has fewer sets when some were removed, whether or not the rest were ticked', () => {
		const done = workout();
		done.tickWorking(done.exercises[1], 1);
		done.exercises[0].sets.pop();

		const offer = done.finish()!;

		expect(describeChanges(offer)).toEqual([`${BENCH_NAME}: 2 sets instead of 3`]);
		expect(updated(offer).exercises[0]).toEqual({ ...push.exercises[0], sets: 2 });
	});

	test('has as many sets as were ticked, if that is more than before', () => {
		const done = workout();
		const [bench] = done.exercises;
		bench.sets.push(newWorkingSet(push.exercises[0]), newWorkingSet(push.exercises[0]));
		done.tickWorking(bench, 4);

		expect(changesOf(done.finish())).toEqual([`${BENCH_NAME}: 4 sets instead of 3`]);
	});

	test('counts a warm-up made a working set, and the reverse', () => {
		const more = workout();
		const [warmup] = more.exercises[0].sets;
		more.tickWorking(more.exercises[0]);
		more.tick(warmup, { isWarmup: false });
		expect(changesOf(more.finish())).toEqual([`${BENCH_NAME}: 4 sets instead of 3`]);

		const fewer = workout();
		const [first, second] = working(fewer.exercises[0]);
		fewer.tick(first, { isWarmup: true });
		fewer.tick(second);
		expect(changesOf(fewer.finish())).toEqual([`${BENCH_NAME}: 2 sets instead of 3`]);
	});

	test('keeps a swapped entry but for its exercise and note', () => {
		const setup = structuredClone(defaultSetup);
		const entry = setup.programme.days.push.exercises[1];
		Object.assign(entry, { note: 'Seat 3', restSeconds: [60, 90, 120] });
		const done = workout({ setup });
		done.tickWorking(done.swap(1, MACHINE_PRESS));

		const offer = done.finish()!;

		expect(describeChanges(offer)).toEqual([`Swap ${PRESS_NAME} for Machine Chest Press`]);
		const kept = { ...entry };
		delete kept.note;
		expect(updated(offer, setup).exercises[1]).toEqual({ ...kept, exercise: MACHINE_PRESS });
	});

	test('counts a swap part way through, with the sets of both', () => {
		const done = workout();
		done.tickWorking(done.exercises[0], 2);
		const swapped = done.swap(0, MACHINE_PRESS);
		done.tickWorking(swapped);

		const offer = done.finish()!;

		expect(describeChanges(offer)).toEqual([`Swap ${BENCH_NAME} for Machine Chest Press`]);
		expect(updated(offer).exercises[0]).toMatchObject({ exercise: MACHINE_PRESS, sets: 3 });
	});

	test('keeps the original if the swapped-in exercise was never ticked', () => {
		const done = workout();
		done.tickWorking(done.exercises[0], 2);
		done.swap(0, MACHINE_PRESS);

		expect(done.finish()).toBeUndefined();
	});

	test('keeps the original after swapping back to it and finishing on it', () => {
		const done = workout();
		done.tickWorking(done.exercises[0], 1);
		done.tickWorking(done.swap(0, MACHINE_PRESS), 1);
		done.tickWorking(done.swap(1, BENCH));
		expect(done.finish()).toBeUndefined();

		done.tickWorking(done.add(CURL), 2);
		const offer = done.finish()!;

		expect(describeChanges(offer)).toEqual([`Add ${CURL_NAME}, 2 sets`]);
		expect(updated(offer).exercises.slice(0, -1)).toEqual(push.exercises);
	});

	test('is still a swap after swapping back with nothing more ticked', () => {
		const done = workout();
		done.tickWorking(done.exercises[0], 1);
		done.tickWorking(done.swap(0, MACHINE_PRESS), 1);
		done.swap(1, BENCH);

		expect(changesOf(done.finish())).toEqual([`Swap ${BENCH_NAME} for Machine Chest Press`]);
	});

	test('tells two of the same exercise apart by their places', () => {
		const setup = structuredClone(defaultSetup);
		const { exercises } = setup.programme.days.push;
		exercises.push({ ...exercises[0], sets: 2, note: 'Back-off' });
		const done = workout({ setup });
		const second = done.exercises.at(-1)!;
		second.sets.push(newWorkingSet(exercises.at(-1)!));
		done.tickWorking(second);

		const offer = done.finish()!;

		expect(describeChanges(offer)).toEqual([`${BENCH_NAME} (number 6): 3 sets instead of 2`]);
		const after = updated(offer, setup).exercises;
		expect(after[0]).toEqual(exercises[0]);
		expect(after.at(-1)).toEqual({ ...exercises.at(-1)!, sets: 3 });
	});

	test('takes the order on screen', () => {
		const done = workout();
		done.tickWorking(done.exercises[0]);
		done.exercises.splice(0, 2, done.exercises[1], done.exercises[0]);

		const offer = done.finish()!;

		expect(describeChanges(offer)).toEqual([expect.stringMatching(`^New order: ${PRESS_NAME}, `)]);
		expect(updated(offer).exercises.slice(0, 2)).toEqual([push.exercises[1], push.exercises[0]]);
	});

	test('says when an exercise leaves a superset', () => {
		const setup = structuredClone(defaultSetup);
		const [bench, press] = setup.programme.days.push.exercises;
		bench.superset = press.superset = 'a';
		const done = workout({ setup });
		done.tickWorking(done.exercises[0]);
		done.exercises.splice(1, 1);

		expect(changesOf(done.finish())).toContain(`${BENCH_NAME} is no longer in a superset`);
	});

	test('is out of date once the workout is changed or removed, but not for other edits', () => {
		const done = workout();
		done.tickWorking(done.add(CURL));
		const offer = done.finish()!;

		const elsewhere = structuredClone(defaultSetup);
		elsewhere.programme.days.pull.name = 'Back';
		expect(isOutOfDate(offer, elsewhere)).toBe(false);
		expect(updateWorkout(offer, elsewhere).setup.programme.days.pull.name).toBe('Back');

		const renamed = structuredClone(defaultSetup);
		renamed.programme.days.push.name = 'Chest';
		expect(isOutOfDate(offer, renamed)).toBe(true);

		const removed = structuredClone(defaultSetup);
		delete removed.programme.days.push;
		expect(isOutOfDate(offer, removed)).toBe(true);
	});
});

describe('a workout started empty', () => {
	test('is saved last, with what was ticked, in the order on screen', () => {
		const done = workout({ day: UNPLANNED_WORKOUT_DAY });
		const bench = done.add(BENCH);
		done.add(MACHINE_PRESS);
		const curl = done.add(CURL);
		done.tickWorking(bench, 2);
		done.tickWorking(curl, 1);
		done.exercises.reverse();

		const offer = done.finish()!;
		const { setup, workoutKey } = addAsWorkout(offer, defaultSetup, 'Arms', new Set(['arms']));

		expect(workoutKey).toBe('arms-2');
		expect(setup.programme.rotation).toEqual([...defaultSetup.programme.rotation, 'arms-2']);
		const { name, exercises } = setup.programme.days[workoutKey];
		expect(name).toBe('Arms');
		expect(exercises.map(({ exercise, sets }) => [exercise, sets])).toEqual([
			[CURL, 1],
			[BENCH, 2]
		]);
		// The rest comes from the setup's own entry.
		expect(exercises[1]).toEqual({ ...push.exercises[0], sets: 2 });
	});

	test('with nothing ticked has no offer', () => {
		const done = workout({ day: UNPLANNED_WORKOUT_DAY });
		done.add(BENCH);

		expect(done.finish()).toBeUndefined();
	});
});

test('a set listed again keeps the order on screen', () => {
	const [first, second, third] = planDay(defaultSetup, 'push');
	const reordered = [third, first];

	expect(addSetsTo(reordered, second).map(({ position }) => position)).toEqual([2, 3, 1]);
	expect(addSetsTo(reordered, { ...third, exercise: CURL }).map((it) => it.exercise)).toEqual([
		third.exercise,
		CURL,
		first.exercise
	]);
});

test('values are the same whatever order their fields are in', () => {
	expect(isSame({ a: 1, b: [2, 3] }, { b: [2, 3], a: 1 })).toBe(true);
	expect(isSame({ b: [2, 3] }, { b: [3, 2] })).toBe(false);
	expect(isSame({ a: 1 }, { a: 1, b: 2 })).toBe(false);
	expect(isSame(null, { a: 1 })).toBe(false);
});
