// What the targets of a workout are worked out from. The workout screen and the preview of a workout
// both use this, so that they always show the same weight and reps.

import type { Equipment } from '#lib/equipment/index.ts';
import type { Exercise } from '#lib/exercises/index.ts';
import { toPastSessions, type SessionWithSets } from '#lib/history/index.ts';
import { nextTarget, type Target } from '#lib/rules/index.ts';
import type { ExerciseInDay, Setup } from '#lib/setup/index.ts';
import { pickEquipment, type EquipmentInUse } from './equipment.ts';
import { confirmedBeforeDownload, mergeHistory } from './merge-history.ts';
import type { DeviceSession } from './storage.ts';

/** The server's history with what's only on the device added, oldest first. */
export const historyForTargets = (
	{
		history,
		changeIdsConfirmedBefore
	}: { history: readonly SessionWithSets[]; changeIdsConfirmedBefore?: readonly string[] },
	onDevice: readonly DeviceSession[]
) => mergeHistory(history, onDevice, confirmedBeforeDownload(changeIdsConfirmedBefore));

/** The equipment an exercise is done on. See `pickEquipment`. */
export function equipmentFor(
	exerciseId: string,
	{ exercises, equipment }: { exercises: readonly Exercise[]; equipment: readonly Equipment[] },
	history: readonly SessionWithSets[],
	pickedId?: string
): EquipmentInUse {
	const type = exercises.find(({ id }) => id === exerciseId)?.equipment;
	return pickEquipment({ id: exerciseId, equipment: type }, equipment, history, pickedId);
}

/**
 * The weight and reps to aim for. Null if there's no history to work them out from, so a starting
 * weight is needed.
 *
 * @param position the exercise's place in the workout, from 1
 * @param pastSessions those before this workout, oldest first
 */
export function targetFor(
	exercise: ExerciseInDay,
	position: number,
	progression: Setup['progression'],
	equipment: EquipmentInUse,
	pastSessions: readonly SessionWithSets[]
): Target | null {
	const target = nextTarget({
		exercise,
		rules: progression[exercise.progression],
		equipment: equipment.id,
		position,
		history: toPastSessions(pastSessions),
		availableWeightsKg: equipment.weightsKg
	});
	return target.kind === 'target' ? target : null;
}
