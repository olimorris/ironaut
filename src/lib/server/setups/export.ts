import { SETUP_EXPORT_FORMAT, type Setup, type SetupExport } from '../../setup/index.ts';
import type { Db } from '../db/index.ts';
import { listUserExercises } from '../exercises/index.ts';
import { toCurrentFormat } from './current-format.ts';
import { currentRevision } from './index.ts';

/**
 * The person's active setup as a file to share. Undefined if the setup is in an older format that
 * can't be migrated.
 */
export function exportActiveSetup(db: Db, userId: number): SetupExport | undefined {
	const current = toCurrentFormat(db, userId, currentRevision(db, userId).setup);
	if (!current.ok) return undefined;

	return {
		format: SETUP_EXPORT_FORMAT,
		setup: current.setup,
		exercises: usedCustomExercises(db, userId, current.setup)
	};
}

function usedCustomExercises(db: Db, userId: number, setup: Setup): SetupExport['exercises'] {
	const usedIds = new Set(
		Object.values(setup.programme.days).flatMap((day) =>
			day.exercises.map(({ exercise }) => exercise)
		)
	);
	return (
		listUserExercises(db, userId)
			.filter(({ id, isCustom }) => isCustom && usedIds.has(id))
			// Each field is named, so that one added to exercises later isn't shared by accident.
			.map(({ id, name, equipment, mainMuscles, secondaryMuscles }) => ({
				id,
				name,
				equipment,
				mainMuscles: [...mainMuscles],
				secondaryMuscles: [...secondaryMuscles]
			}))
	);
}
