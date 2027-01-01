import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, test } from 'vitest';
import { nextTarget } from '../../rules/index.ts';
import { defaultSetup } from '../../setup/built-in/default.ts';
import type { Setup } from '../../setup/index.ts';
import type { WorkoutSet } from '../../history/index.ts';
import { addAccount } from '../auth/testing.ts';
import type { Db } from '../db/index.ts';
import { setupProposals } from '../db/schema.ts';
import { createTestDb } from '../db/testing.ts';
import { addEquipment, listEquipment, removeEquipment } from '../equipment/index.ts';
import { addSession, addSet } from '../history/index.ts';
import { importSetup } from '../setups/import.ts';
import { proposeSetup } from '../setups/index.ts';
import { replayProposal } from './index.ts';

const BENCH = 'barbell-bench-press';
const PRESS = 'dumbbell-shoulder-press';

let db: Db;
let ann: number;
let barbell: string;

beforeEach(async () => {
	db = createTestDb();
	ann = (await addAccount(db, 'Ann')).id;
	barbell = addEquipment(db, ann, {
		name: 'Gym bar',
		type: 'barbell',
		weights: { listKg: [30, 32, 34, 36] }
	}).id;
});

type Lift = Partial<WorkoutSet> & { reps: number[] };

/** Stores a push session on a day of December 2026. Each lift is a bench press unless it says. */
function train(day: number, ...lifts: Lift[]) {
	const date = `2026-12-${String(day).padStart(2, '0')}`;
	const id = randomUUID();
	addSession(db, ann, { id, date, startedAt: `${date}T10:00:00.000Z`, setupDay: 'push' });
	for (const { reps, ...lift } of lifts) {
		for (const fullReps of reps) {
			addSet(db, ann, {
				id: randomUUID(),
				sessionId: id,
				exercise: BENCH,
				equipment: barbell,
				position: 1,
				weightKg: 32,
				fullReps,
				partialReps: 0,
				restPauseReps: 0,
				isWarmup: false,
				reachedFailure: false,
				setupRevision: 1,
				completedAt: `${date}T10:05:00.000Z`,
				...lift
			});
		}
	}
	return id;
}

/** Proposes the default setup with changes made to a copy of it. */
function propose(change: (setup: Setup) => void): number {
	const setup = structuredClone(defaultSetup);
	change(setup);
	const result = proposeSetup(db, ann, { setup, baseRevision: 1 });
	if (!('proposal' in result)) throw new Error('The test proposal was refused');
	return result.proposal.id;
}

/** Moves up as soon as every set reaches the bottom of the rep range. */
const increaseSooner = (setup: Setup) => {
	setup.progression.double[1].when = { allSetsAtLeast: 'range.min' };
};
const benchIn = (setup: Setup) => setup.programme.days.push.exercises[0];

const replay = (proposal: number, unit: 'kg' | 'lb' = 'kg') =>
	replayProposal(db, ann, proposal, unit)!;

describe('differences', () => {
	test('gives both targets, worked out from the sessions before', () => {
		train(1, { reps: [8, 8, 8] });
		const second = train(3, { reps: [5, 5, 5] });

		const result = replay(propose(increaseSooner));

		expect(result).toMatchObject({
			outcome: 'targetsDiffer',
			summary: '1 target would have changed in the last 2 sessions.',
			sessionCount: 2,
			notCompared: []
		});
		// The second session's low reps would hold the weight, so they weren't used for its target.
		expect(result.differences).toEqual([
			{
				sessionId: second,
				date: '2026-12-03',
				exercise: BENCH,
				exerciseName: 'Barbell Bench Press',
				equipment: barbell,
				position: 1,
				active: { kind: 'target', weightKg: 32, aimReps: 9 },
				proposed: { kind: 'target', weightKg: 34, aimReps: 6, flag: 'weightUp' },
				sentence:
					'Barbell Bench Press on 3 Dec 2026: this would have set 34 kg for 6 reps instead of 32 kg for 9 reps, and shown the message "weightUp" instead of no message.'
			}
		]);
	});

	test('says only what differs', () => {
		train(1, { reps: [8, 8, 8] });
		train(3, { reps: [8, 8, 8] });
		const sentenceFor = (then: Setup['progression'][string][number]['then']) =>
			replay(propose((setup) => (setup.progression.double[2].then = then))).differences[0].sentence;
		const start = 'Barbell Bench Press on 3 Dec 2026: this would have';

		expect(sentenceFor({ weight: 'increase', aimReps: 'last+1' })).toBe(
			`${start} set 34 kg instead of 32 kg.`
		);
		expect(sentenceFor({ weight: 'hold', aimReps: 'range.max' })).toBe(
			`${start} aimed for 10 reps instead of 9 at 32 kg.`
		);
		expect(sentenceFor({ weight: 'hold', aimReps: 'last+1', flag: 'decline' })).toBe(
			`${start} shown the message "decline" instead of no message.`
		);
	});

	test("uses the person's unit in sentences, and kg in data", () => {
		train(1, { reps: [8, 8, 8] });
		train(3, { reps: [8, 8, 8] });
		const proposal = propose((setup) => {
			setup.progression.double[2].then.weight = 'increase';
		});

		const [difference] = replay(proposal, 'lb').differences;

		expect(difference.sentence).toContain('set 74.96 lb instead of 70.55 lb.');
		expect(difference.proposed).toMatchObject({ weightKg: 34 });
	});

	describe('weights that read the same', () => {
		/** Two weights that both read "34 kg", but 74.96 lb and 74.97 lb. */
		function trainBelowAHairHeavier() {
			const { id } = addEquipment(db, ann, {
				name: 'Fine bar',
				type: 'barbell',
				weights: { listKg: [32, 34, 34.004] }
			});
			train(1, { reps: [8, 8, 8], equipment: id, weightKg: 34 });
			train(3, { reps: [8, 8, 8], equipment: id, weightKg: 34 });
		}
		const increase = (aimReps: 'last+1' | 'range.max', flag?: string) =>
			propose((setup) => {
				setup.progression.double[2].then = { weight: 'increase', aimReps, flag };
			});

		test('are not listed or counted', () => {
			trainBelowAHairHeavier();

			expect(replay(increase('last+1'))).toMatchObject({
				outcome: 'sameTargets',
				summary: 'No targets would have changed in the last 2 sessions.',
				differences: []
			});
		});

		test('are listed in a unit where they read differently', () => {
			trainBelowAHairHeavier();

			expect(replay(increase('last+1'), 'lb').differences[0].sentence).toContain(
				'set 74.97 lb instead of 74.96 lb.'
			);
		});

		test('are left out of a sentence about reps or a message', () => {
			trainBelowAHairHeavier();
			const start = 'Barbell Bench Press on 3 Dec 2026: this would have';

			expect(replay(increase('range.max')).differences[0].sentence).toBe(
				`${start} aimed for 10 reps instead of 9 at 34 kg.`
			);
			expect(replay(increase('last+1', 'decline')).differences[0].sentence).toBe(
				`${start} shown the message "decline" instead of no message.`
			);
		});
	});

	test('gives what the rule engine gives', () => {
		const reps = [
			[10, 10, 10],
			[9, 9, 9],
			[8, 8, 8]
		];
		reps.forEach((sets, index) => train(index + 1, { reps: sets }));
		train(9, { reps: [8, 8, 8] });
		const proposal = propose((setup) => {
			setup.progression.double[0].then = { weight: { reduce: 5 }, aimReps: 'range.max' };
		});
		const history = reps.map((sets) => ({
			sets: sets.map((fullReps) => ({
				exercise: BENCH,
				equipment: barbell,
				position: 1,
				isWarmup: false,
				weightKg: 32,
				fullReps
			}))
		}));
		const target = (then: object) =>
			nextTarget({
				exercise: benchIn(defaultSetup),
				rules: [{ when: { declines: 2 }, then: then as never }, { then: { weight: 'hold' } }],
				equipment: barbell,
				position: 1,
				history,
				availableWeightsKg: [30, 32, 34, 36]
			});

		expect(replay(proposal).differences).toMatchObject([
			{
				date: '2026-12-09',
				active: target({ weight: 'hold', aimReps: 'last+1', flag: 'decline' }),
				proposed: target({ weight: { reduce: 5 }, aimReps: 'range.max' })
			}
		]);
	});

	test('replays the last 10 sessions, but learns from all the earlier ones', () => {
		for (let day = 1; day <= 12; day++) train(day, { reps: [8, 8, 8] });
		// A session with only a warm-up doesn't use up one of the 10.
		train(13, { reps: [8], isWarmup: true });
		const proposal = propose((setup) => {
			setup.progression.double.splice(2, 0, {
				when: { sessionsAtWeight: 11 },
				then: { weight: 'increase', aimReps: 'last+1' }
			});
		});

		const result = replay(proposal);

		expect(result.sessionCount).toBe(10);
		expect(result.newExercises).toEqual([]);
		expect(result.differences.map(({ date }) => date)).toEqual(['2026-12-12']);
	});

	test('says when only one of the setups has the exercise', () => {
		train(1, { reps: [8, 8, 8] }, { exercise: 'dips', position: 2, weightKg: 30, reps: [8] });
		train(3, { reps: [8, 8, 8] }, { exercise: 'dips', position: 2, weightKg: 30, reps: [8] });
		const proposal = propose((setup) => {
			benchIn(setup).exercise = 'barbell-squat';
		});

		expect(replay(proposal).differences).toMatchObject([
			{
				active: { kind: 'target' },
				proposed: { kind: 'notInSetup' },
				sentence:
					"Barbell Bench Press on 3 Dec 2026: this would have set no target instead of 32 kg for 9 reps, because the proposal doesn't include the exercise."
			}
		]);
	});

	test('finds an exercise that the proposal moved to a renamed day', () => {
		train(1, { reps: [8, 8, 8] });
		train(3, { reps: [8, 8, 8] });
		const proposal = propose(({ programme }) => {
			programme.days.chest = programme.days.push;
			delete programme.days.push;
			programme.rotation[0] = 'chest';
		});

		expect(replay(proposal).outcome).toBe('sameTargets');
	});

	test('matches the second time in a workout to the second entry in the day', () => {
		const twice = [{ reps: [8, 8, 8] }, { reps: [8, 8, 8], position: 4 }];
		train(1, ...twice);
		train(3, ...twice);
		const proposal = propose((setup) => {
			setup.progression.jump = [{ then: { weight: 'increase', aimReps: 'last+1' } }];
			setup.programme.days.push.exercises.push({ ...benchIn(setup), progression: 'jump' });
		});

		expect(replay(proposal).differences.map(({ sentence }) => sentence)).toEqual([
			'Barbell Bench Press (exercise 4, Gym bar) on 3 Dec 2026: this would have set 34 kg instead of 32 kg.'
		]);
	});
});

describe('when there is nothing to show', () => {
	test('says that nothing would have changed', () => {
		train(1, { reps: [8, 8, 8] });
		train(3, { reps: [8, 8, 8] });

		expect(replay(propose((setup) => (setup.name = 'Renamed')))).toMatchObject({
			outcome: 'sameTargets',
			summary: 'No targets would have changed in the last 2 sessions.',
			differences: []
		});
	});

	test("says that there's no history", () => {
		expect(replay(propose(increaseSooner))).toEqual({
			outcome: 'noHistory',
			summary: "There's no workout history to replay yet.",
			sessionCount: 0,
			differences: [],
			newExercises: [],
			notCompared: []
		});
	});

	test('says that an exercise was new in a session', () => {
		const id = train(1, { reps: [8, 8, 8] });

		expect(replay(propose(increaseSooner))).toMatchObject({
			outcome: 'nothingCompared',
			summary: 'No targets could be compared in the last session.',
			newExercises: [
				{
					exercise: BENCH,
					firstDone: { sessionId: id, equipment: barbell },
					sentence:
						'Barbell Bench Press on 1 Dec 2026: the first time on this equipment (Gym bar), so there was no earlier session to set a target from.'
				}
			]
		});
	});

	test('says that an exercise the proposal adds has never been done', () => {
		const proposal = propose((setup) => {
			benchIn(setup).exercise = 'dumbbell-bench-press';
			setup.programme.days.push.exercises[1].exercise = PRESS;
		});

		expect(replay(proposal).newExercises).toEqual([
			{
				exercise: 'dumbbell-bench-press',
				exerciseName: 'Dumbbell Bench Press',
				firstDone: null,
				sentence:
					'Dumbbell Bench Press: new in this proposal and never done before, so it needs a starting weight.'
			}
		]);
	});

	test("says that removed equipment can't be compared", () => {
		train(1, { reps: [8, 8, 8] });
		train(3, { reps: [8, 8, 8] });
		removeEquipment(db, ann, barbell);

		expect(replay(propose(increaseSooner))).toMatchObject({
			outcome: 'nothingCompared',
			differences: [],
			notCompared: [
				{
					date: '2026-12-03',
					sentence:
						'Barbell Bench Press on 3 Dec 2026: not compared, because its equipment (Gym bar) has been removed.'
				}
			]
		});
	});

	test("says that a setup in a format it can't migrate wasn't replayed", () => {
		const proposal = propose(increaseSooner);
		const setup = { ...defaultSetup, schema: 'ironaut/0' } as unknown as Setup;
		db.update(setupProposals).set({ setup }).run();

		expect(replay(proposal)).toMatchObject({ outcome: 'setupUnreadable', differences: [] });
	});
});

test("finds nobody else's proposal, or one that doesn't exist", async () => {
	const proposal = propose(increaseSooner);
	const bob = (await addAccount(db, 'Bob')).id;

	expect(replayProposal(db, bob, proposal, 'kg')).toBeUndefined();
	expect(replayProposal(db, ann, 99, 'kg')).toBeUndefined();
});

test('changes nothing, even where reading would store defaults', async () => {
	const snapshot = () => db.$client.serialize().toString('base64');
	train(1, { reps: [8, 8, 8] });
	train(3, { reps: [8, 8, 8] });
	const proposal = propose(increaseSooner);
	// Bob has no setup or equipment stored, so reading either would add it.
	const bob = (await addAccount(db, 'Bob')).id;
	db.insert(setupProposals).values({ userId: bob, baseRevision: 1, setup: defaultSetup }).run();
	const before = snapshot();

	expect(replay(proposal).outcome).toBe('targetsDiffer');
	expect(replayProposal(db, bob, proposal + 1, 'kg')?.outcome).toBe('noHistory');

	expect(snapshot()).toBe(before);
	expect(listEquipment(db, ann).some(({ id }) => id === barbell)).toBe(true);
});

test('names an exercise that comes with an import before it has been added', () => {
	const id = 'custom-0123456789abcdef';
	const setup = structuredClone(defaultSetup);
	benchIn(setup).exercise = id;
	const exercise = {
		id,
		name: 'Landmine press',
		equipment: 'barbell',
		mainMuscles: ['chest'],
		secondaryMuscles: []
	};
	const file = { format: 'ironaut-export/1', setup, exercises: [exercise] };
	const result = importSetup(db, ann, new TextEncoder().encode(JSON.stringify(file)));
	if (!('proposal' in result)) throw new Error('The test file was refused');

	expect(replay(result.proposal.id).newExercises).toMatchObject([
		{ exercise: id, exerciseName: 'Landmine press' }
	]);
});
