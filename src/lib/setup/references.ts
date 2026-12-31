import { MESSAGE_PLACEHOLDERS, type ProgressionRule, type Setup } from './schema';
import { formatPath, type PathSegment, type SetupError } from './setup-error';

/** Finds mistakes that need more than one part of the setup, or the exercise library, to see. */
export function findReferenceErrors(setup: Setup, exerciseIds: ReadonlySet<string>): SetupError[] {
	return [
		...checkRotation(setup),
		...checkExercises(setup, exerciseIds),
		...checkProgression(setup),
		...checkPlaceholders(setup),
		...checkWorkoutScreen(setup)
	];
}

function errorAt(path: readonly PathSegment[], message: string): SetupError {
	return { path: formatPath(path), message };
}

function checkName(
	name: string | undefined,
	section: Record<string, unknown>,
	sectionPath: string,
	path: readonly PathSegment[]
): SetupError[] {
	// `hasOwn`, because `in` would accept inherited names such as "constructor".
	if (name === undefined || Object.hasOwn(section, name)) {
		return [];
	}
	return [errorAt(path, `${JSON.stringify(name)} isn't defined in ${sectionPath}`)];
}

function checkRotation({ programme }: Setup): SetupError[] {
	return programme.rotation.flatMap((dayKey, index) =>
		checkName(dayKey, programme.days, 'programme.days', ['programme', 'rotation', index])
	);
}

function checkExercises(setup: Setup, exerciseIds: ReadonlySet<string>): SetupError[] {
	return Object.entries(setup.programme.days).flatMap(([dayKey, day]) =>
		day.exercises.flatMap(({ exercise, warmup, progression }, index) => {
			const path = ['programme', 'days', dayKey, 'exercises', index];
			const exerciseErrors = exerciseIds.has(exercise)
				? []
				: [errorAt([...path, 'exercise'], `No exercise has the ID "${exercise}"`)];
			return [
				...exerciseErrors,
				...checkName(warmup, setup.warmups, 'warmups', [...path, 'warmup']),
				...checkName(progression, setup.progression, 'progression', [...path, 'progression'])
			];
		})
	);
}

function checkProgression({ progression, voice }: Setup): SetupError[] {
	return Object.entries(progression).flatMap(([name, rules]) =>
		rules.flatMap((rule, index) => {
			const path = ['progression', name, index];
			const isLast = index === rules.length - 1;
			return [
				...checkRulePosition(rule, isLast, [...path, 'when']),
				...checkName(rule.then.flag, voice, 'voice', [...path, 'then', 'flag'])
			];
		})
	);
}

function checkRulePosition(
	rule: ProgressionRule,
	isLast: boolean,
	path: readonly PathSegment[]
): SetupError[] {
	if (isLast && rule.when) {
		return [errorAt(path, 'The last rule must not have a `when`, so there is always a target')];
	}
	if (!isLast && !rule.when) {
		return [
			errorAt(path, 'Only the last rule can leave out `when`, because later rules would never run')
		];
	}
	return [];
}

function checkPlaceholders({ voice, screens }: Setup): SetupError[] {
	const voiceErrors = Object.entries(voice).flatMap(([name, message]) =>
		findUnknownPlaceholders(message, ['voice', name])
	);
	const wordingErrors = screens.workout.flatMap((component, index) =>
		component.component === 'target' && component.wording !== undefined
			? findUnknownPlaceholders(component.wording, ['screens', 'workout', index, 'wording'])
			: []
	);
	return [...voiceErrors, ...wordingErrors];
}

function findUnknownPlaceholders(text: string, path: readonly PathSegment[]): SetupError[] {
	const known = MESSAGE_PLACEHOLDERS.map((name) => `{${name}}`);
	const used = new Set(text.match(/\{[^{}]*\}/g));
	return [...used]
		.filter((placeholder) => !known.includes(placeholder))
		.map((placeholder) =>
			errorAt(path, `Unknown placeholder ${placeholder}. Use ${known.join(', ')}`)
		);
}

function checkWorkoutScreen({ screens }: Setup): SetupError[] {
	const present = new Set(screens.workout.map(({ component }) => component));
	const missing: string[] = [];
	if (!present.has('rep-stepper')) {
		missing.push('No way to enter reps. Add `rep-stepper`');
	}
	if (!present.has('weight-stepper') && !present.has('target')) {
		missing.push('No way to enter weight. Add `weight-stepper` or `target`');
	}
	if (!present.has('done-button')) {
		missing.push('No way to save the set. Add `done-button`');
	}
	return missing.map((message) => errorAt(['screens', 'workout'], message));
}
