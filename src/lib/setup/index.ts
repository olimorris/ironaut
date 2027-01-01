export { defaultSetup } from './built-in/default';
export { describeRest, describeSuperset } from './describe-exercise';
export { replaceExerciseIds, usedExerciseIds } from './exercise-ids';
export { SETUP_EXPORT_FORMAT, setupExportSchema, type SetupExport } from './export';
export { fiveByFiveExampleSetup } from './built-in/five-by-five';
export { heavyDutyExampleSetup } from './built-in/heavy-duty';
export { currentFormat, migrateSetup, type SetupMigration } from './migrate';
export { setupJsonSchema } from './schema';
export type {
	Day,
	ExerciseInDay,
	Programme,
	ProgressionRule,
	RuleCondition,
	RuleResult,
	Setup,
	WarmupStep,
	WorkoutComponent
} from './schema';
export type { SetupError } from './setup-error';
export { findSupersetPartners } from './supersets';
export { validateSetup, type SetupValidation } from './validate';
