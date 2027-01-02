import {
	describeRest,
	describeSuperset,
	findSupersetPartners,
	type Day,
	type ExerciseInDay,
	type ProgressionRule,
	type RuleCondition,
	type RuleResult,
	type Setup,
	type WarmupStep,
	type WorkoutComponent
} from '../../setup/index.ts';

// People approve a proposal from these sentences, so every difference has to produce one. The
// tables of fields below are typed so that a field added to the format won't compile until it's
// described here. Names and messages from a setup are quoted, because an agent may have chosen them.

const NOT_SET = 'not set';

/**
 * Says what changed between two setups, as a list of plain English sentences. The list is empty if
 * they're the same. `exerciseNames` has each exercise's name by its ID.
 */
export function describeChanges(
	before: Setup,
	after: Setup,
	exerciseNames: ReadonlyMap<string, string>
): string[] {
	return [
		...becomes('Setup format: ', quote(before.schema), quote(after.schema)),
		...becomes('Setup name: ', quote(before.name), quote(after.name)),
		...describeProgramme(before, after, exerciseNames),
		...describeNamedParts('Warm-up', before.warmups, after.warmups, warmupText),
		...describeProgression(before, after),
		...describeNamedParts('Message', before.voice, after.voice, quote),
		...becomes('Workout style: ', workoutStyleText(before), workoutStyleText(after)),
		...describeWorkoutScreen(before, after)
	];
}

/** Escapes line breaks too, so that a name can't look like another sentence in the list. */
const quote = (text: string) => JSON.stringify(text);

/** One sentence, or none if the two texts are the same. `subject` ends with its own punctuation. */
function becomes(subject: string, before: string, after: string): string[] {
	return before === after ? [] : [`${subject}${before} becomes ${after}`];
}

const countOf = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

// Programme

function describeProgramme(
	{ programme: before }: Setup,
	{ programme: after }: Setup,
	exerciseNames: ReadonlyMap<string, string>
): string[] {
	const labels = labelDays(before.days, after.days);
	const beforeDays = new Map(Object.entries(before.days));
	const afterDays = new Map(Object.entries(after.days));

	const daySentences = matchByKey(beforeDays, afterDays).flatMap(({ key, before, after }) => {
		const label = labels.get(key)!;
		if (!after) return [`${label.before}: day removed`];
		if (!before) return [`${label.after}: day added`];
		return becomes('Day name: ', label.before, label.after);
	});

	// Compares the keys, because renaming a day changes the text but not the order.
	const rotationChanged = JSON.stringify(before.rotation) !== JSON.stringify(after.rotation);
	const rotationBefore = before.rotation.map((dayKey) => labels.get(dayKey)!.before).join(', ');
	const rotationAfter = after.rotation.map((dayKey) => labels.get(dayKey)!.after).join(', ');
	const rotationSentences = rotationChanged
		? [`Order of days: ${rotationBefore} becomes ${rotationAfter}`]
		: [];

	return [
		...daySentences,
		...rotationSentences,
		...becomes('Minimum rest days: ', orNotSet(before.minRestDays), orNotSet(after.minRestDays)),
		...describeExercises(beforeDays, afterDays, labels, exerciseNames)
	];
}

type DayLabels = ReadonlyMap<string, { before: string; after: string }>;

/** Each day's quoted name. Days that share a name have their key added, to tell them apart. */
function labelDays(before: Record<string, Day>, after: Record<string, Day>): DayLabels {
	const keysByName = new Map<string, Set<string>>();
	for (const [key, { name }] of [...Object.entries(before), ...Object.entries(after)]) {
		keysByName.set(name, (keysByName.get(name) ?? new Set()).add(key));
	}
	const label = (key: string, { name }: Day) =>
		keysByName.get(name)!.size > 1 ? `${quote(name)} (key ${quote(key)})` : quote(name);

	const matches = matchByKey(new Map(Object.entries(before)), new Map(Object.entries(after)));
	return new Map(
		matches.map(({ key, before, after }) => [
			key,
			{ before: label(key, before ?? after!), after: label(key, after ?? before!) }
		])
	);
}

function describeExercises(
	beforeDays: ReadonlyMap<string, Day>,
	afterDays: ReadonlyMap<string, Day>,
	labels: DayLabels,
	exerciseNames: ReadonlyMap<string, string>
): string[] {
	const daysByExercise = new Map<string, Set<string>>();
	for (const [dayKey, { exercises }] of [...beforeDays, ...afterDays]) {
		for (const { exercise } of exercises) {
			daysByExercise.set(exercise, (daysByExercise.get(exercise) ?? new Set()).add(dayKey));
		}
	}

	return [...afterDays].flatMap(([dayKey, afterDay]) => {
		const day = labels.get(dayKey)!.after;
		const beforeExercises = keyByOccurrence(
			beforeDays.get(dayKey)?.exercises ?? [],
			({ exercise }) => exercise
		);
		const afterExercises = keyByOccurrence(afterDay.exercises, ({ exercise }) => exercise);
		const nameOf = ({ value, occurrence }: Occurrence<ExerciseInDay>) =>
			(exerciseNames.get(value.exercise) ?? value.exercise) + occurrenceText(occurrence);
		const partnersBefore = supersetPartnerNames(beforeExercises, nameOf);
		const partnersAfter = supersetPartnerNames(afterExercises, nameOf);

		const matches = matchByKey(beforeExercises, afterExercises);
		const sentences = matches.flatMap(({ key, before, after }) => {
			if (!after) return [`${nameOf(before!)}: removed from ${day}`];
			if (!before) {
				const details = exerciseText(after.value, partnersAfter.get(key)!);
				return [`${nameOf(after)}: added to ${day}, ${details}`];
			}

			const isOnOtherDays = daysByExercise.get(after.value.exercise)!.size > 1;
			const subject = isOnOtherDays ? `${nameOf(after)} on ${day}` : nameOf(after);
			return EXERCISE_FIELDS.flatMap((field) =>
				becomes(
					`${subject}: `,
					exerciseFieldTexts[field](before.value, partnersBefore.get(key)!),
					exerciseFieldTexts[field](after.value, partnersAfter.get(key)!)
				)
			);
		});

		// A new day's exercises are already listed in order.
		const hasNewOrder = beforeDays.has(dayKey) && isReordered(beforeExercises, afterExercises);
		const order = [...afterExercises.values()].map(nameOf).join(', ');
		return hasNewOrder
			? [...sentences, `${day}: exercises are now in the order ${order}`]
			: sentences;
	});
}

/** For each exercise in a day, by its key, the names of the others in its superset. */
function supersetPartnerNames(
	dayExercises: ReadonlyMap<string, Occurrence<ExerciseInDay>>,
	nameOf: (exercise: Occurrence<ExerciseInDay>) => string
): ReadonlyMap<string, string[]> {
	const inOrder = [...dayExercises.values()];
	const exercises = inOrder.map(({ value }) => value);
	return new Map(
		[...dayExercises.keys()].map((key, index) => {
			const names = findSupersetPartners(exercises, index).map((partner) =>
				nameOf(inOrder[partner])
			);
			// Sorted, so that a new order, which has its own sentence, doesn't look like new partners.
			return [key, names.sort()];
		})
	);
}

type ExerciseField = Exclude<keyof ExerciseInDay, 'exercise'>;

const exerciseFieldTexts: Record<
	ExerciseField,
	(exercise: ExerciseInDay, supersetPartners: readonly string[]) => string
> = {
	sets: ({ sets }) => countOf(sets, 'set'),
	repRange: ({ repRange: [min, max] }) =>
		min === max ? countOf(min, 'rep') : `${min} to ${max} reps`,
	toFailure: ({ toFailure }) => `to failure ${orNotSet(toFailure)}`,
	warmup: ({ warmup }) => `warm-up ${warmup === undefined ? NOT_SET : quote(warmup)}`,
	progression: ({ progression }) => `progression ${quote(progression)}`,
	note: ({ note }) => `note ${note === undefined ? NOT_SET : quote(note)}`,
	restSeconds: ({ restSeconds }) =>
		restSeconds === undefined ? `rest ${NOT_SET}` : describeRest(restSeconds),
	// Leaves out the label, which means nothing to a person and can change without any effect.
	superset: ({ superset }, supersetPartners) =>
		superset === undefined ? 'not in a superset' : describeSuperset(supersetPartners)
};
const EXERCISE_FIELDS = Object.keys(exerciseFieldTexts) as ExerciseField[];

const exerciseText = (exercise: ExerciseInDay, supersetPartners: readonly string[]) =>
	EXERCISE_FIELDS.filter((field) => exercise[field] !== undefined)
		.map((field) => exerciseFieldTexts[field](exercise, supersetPartners))
		.join(', ');

// Warm-ups and messages

/** Describes a part of the setup whose keys are names that its author chose. */
function describeNamedParts<Part>(
	kind: string,
	before: Record<string, Part>,
	after: Record<string, Part>,
	textOf: (part: Part) => string
): string[] {
	const matches = matchByKey(new Map(Object.entries(before)), new Map(Object.entries(after)));
	return matches.flatMap(({ key, before, after }) => {
		const subject = `${kind} ${quote(key)}: `;
		if (after === undefined) return [`${subject}removed`];
		if (before === undefined) return [`${subject}added, ${textOf(after)}`];
		return becomes(subject, textOf(before), textOf(after));
	});
}

const warmupText = (steps: WarmupStep[]) =>
	steps.map(({ percent, reps }) => `${countOf(reps, 'rep')} at ${percent}%`).join(' then ') ||
	'no sets';

// Progression

function describeProgression({ progression: before }: Setup, { progression: after }: Setup) {
	const matches = matchByKey(new Map(Object.entries(before)), new Map(Object.entries(after)));
	return matches.flatMap(({ key, before, after }) => {
		const subject = `Progression ${quote(key)}`;
		if (!after) return [`${subject}: removed`];
		if (!before) return [`${subject}: added, ${numberedRules(after.map(ruleText))}`];
		return describeRules(subject, before.map(ruleText), after.map(ruleText));
	});
}

function describeRules(subject: string, before: string[], after: string[]): string[] {
	const beforeRules = keyByOccurrence(before, (rule) => rule);
	const afterRules = keyByOccurrence(after, (rule) => rule);
	const hasSameRules =
		before.length === after.length && [...beforeRules.keys()].every((key) => afterRules.has(key));

	if (before.length === after.length && !hasSameRules) {
		return after.flatMap((rule, index) =>
			becomes(`${subject}, rule ${index + 1}: `, before[index], rule)
		);
	}

	const sentences = matchByKey(beforeRules, afterRules).flatMap(({ before, after }) => {
		if (!after) return [`${subject}: rule removed, ${before!.value}`];
		if (!before) return [`${subject}: rule added, ${after.value}`];
		return [];
	});
	return isReordered(beforeRules, afterRules)
		? [...sentences, `${subject}: rules are now in the order ${numberedRules(after)}`]
		: sentences;
}

const numberedRules = (rules: string[]) =>
	rules.map((rule, index) => `(${index + 1}) ${rule}`).join('; ');

function ruleText({ when, then }: ProgressionRule): string {
	const result = RESULT_FIELDS.filter((field) => then[field] !== undefined).map((field) =>
		resultTexts[field](then)
	);
	if (!when) return `otherwise ${result.join(', ')}`;
	const conditions = CONDITION_FIELDS.filter((field) => when[field] !== undefined).map((field) =>
		conditionTexts[field](when)
	);
	return `if ${conditions.join(' and ')}, ${result.join(', ')}`;
}

type RepThreshold = NonNullable<RuleCondition['allSetsAtLeast']>;

const repsText = (reps: RepThreshold) => {
	if (reps === 'range.min') return 'the bottom of the rep range';
	if (reps === 'range.max') return 'the top of the rep range';
	return countOf(reps, 'rep');
};

// Each is only called for a field that's there.
const conditionTexts: Record<keyof RuleCondition, (when: RuleCondition) => string> = {
	allSetsAtLeast: (when) => `every set reaches ${repsText(when.allSetsAtLeast!)}`,
	anySetBelow: (when) => `any set is below ${repsText(when.anySetBelow!)}`,
	declines: (when) => `there are ${countOf(when.declines!, 'decline')} in a row`,
	sessionsAtWeight: (when) =>
		`there are ${countOf(when.sessionsAtWeight!, 'session')} at the same weight`
};
const CONDITION_FIELDS = Object.keys(conditionTexts) as (keyof RuleCondition)[];

const resultTexts: Record<keyof RuleResult, (then: RuleResult) => string> = {
	weight: ({ weight }) => {
		if (weight === 'hold') return 'keep the weight';
		if (weight === 'increase') return 'increase the weight';
		return `reduce the weight by ${weight.reduce}%`;
	},
	aimReps: ({ aimReps }) =>
		`aim for ${aimReps === 'last+1' ? 'one more rep than last time' : repsText(aimReps!)}`,
	flag: ({ flag }) => `show the message ${quote(flag!)}`
};
const RESULT_FIELDS = Object.keys(resultTexts) as (keyof RuleResult)[];

// Workout screen

type WorkoutStyle = NonNullable<Setup['screens']['workoutStyle']>;

const workoutStyleNames: Record<WorkoutStyle, string> = {
	'one-page': 'the whole workout on one page',
	'one-set': 'one set at a time'
};

function workoutStyleText({ screens: { workoutStyle } }: Setup): string {
	if (workoutStyle === undefined) return `${NOT_SET} (${workoutStyleNames['one-page']})`;
	return workoutStyleNames[workoutStyle];
}

type OptionsOf<Component> = Component extends unknown
	? Exclude<keyof Component, 'component'>
	: never;
type ComponentOption = OptionsOf<WorkoutComponent>;

const optionNames: Record<ComponentOption, string> = {
	size: 'size',
	wording: 'wording',
	sessions: 'sessions shown',
	open: 'starts open',
	start: 'starting reps',
	shown: 'shown',
	kind: 'kind',
	seconds: 'seconds',
	autoStart: 'starts automatically',
	position: 'position',
	colour: 'colour'
};
const COMPONENT_OPTIONS = Object.keys(optionNames) as ComponentOption[];

function describeWorkoutScreen({ screens: before }: Setup, { screens: after }: Setup): string[] {
	const beforeComponents = keyByOccurrence(before.workout, ({ component }) => component);
	const afterComponents = keyByOccurrence(after.workout, ({ component }) => component);
	const nameOf = ({ value, occurrence }: Occurrence<WorkoutComponent>) =>
		value.component.replaceAll('-', ' ') + occurrenceText(occurrence);

	const sentences = matchByKey(beforeComponents, afterComponents).flatMap(({ before, after }) => {
		if (!after) return [`Workout screen: ${nameOf(before!)} removed`];
		if (!before) {
			const options = COMPONENT_OPTIONS.filter(
				(option) => optionValue(after.value, option) !== NOT_SET
			)
				.map((option) => `, ${optionNames[option]} ${optionValue(after.value, option)}`)
				.join('');
			return [`Workout screen: ${nameOf(after)} added${options}`];
		}
		return COMPONENT_OPTIONS.flatMap((option) =>
			becomes(
				`Workout screen, ${nameOf(after)}: ${optionNames[option]} `,
				optionValue(before.value, option),
				optionValue(after.value, option)
			)
		);
	});

	const order = [...afterComponents.values()].map(nameOf).join(', ');
	return isReordered(beforeComponents, afterComponents)
		? [...sentences, `Workout screen: parts are now in the order ${order}`]
		: sentences;
}

function optionValue(component: WorkoutComponent, option: ComponentOption): string {
	const value = (component as Partial<Record<ComponentOption, string | number | boolean>>)[option];
	// The only option with free text, so the only one that could be mistaken for our own words.
	if (option === 'wording' && value !== undefined) return quote(String(value));
	if (option === 'start' && value === 'aimReps') return 'the reps to aim for';
	return orNotSet(value);
}

// Shared

function orNotSet(value: string | number | boolean | undefined): string {
	if (value === undefined) return NOT_SET;
	if (typeof value === 'boolean') return value ? 'yes' : 'no';
	return String(value);
}

/** Pairs up two versions by key: first those in `before`, in its order, then the added ones. */
function matchByKey<T>(before: ReadonlyMap<string, T>, after: ReadonlyMap<string, T>) {
	const keys = new Set([...before.keys(), ...after.keys()]);
	return [...keys].map((key) => ({ key, before: before.get(key), after: after.get(key) }));
}

/** A value from a list, where `occurrence` is 2 for the second with the same name, and so on. */
interface Occurrence<T> {
	value: T;
	occurrence: number;
}

/** Keys a list by name. A name can be repeated, so the key counts how often it has come up. */
function keyByOccurrence<T>(values: readonly T[], nameOf: (value: T) => string) {
	const counts = new Map<string, number>();
	const keyed = new Map<string, Occurrence<T>>();
	for (const value of values) {
		const name = nameOf(value);
		const occurrence = (counts.get(name) ?? 0) + 1;
		counts.set(name, occurrence);
		keyed.set(`${occurrence} ${name}`, { value, occurrence });
	}
	return keyed;
}

const occurrenceText = (occurrence: number) => (occurrence === 1 ? '' : ` (number ${occurrence})`);

/**
 * Whether the new order needs saying. It doesn't if things were only removed, or added at the end,
 * because the sentences about those already give the order.
 */
function isReordered(before: ReadonlyMap<string, unknown>, after: ReadonlyMap<string, unknown>) {
	const kept = [...before.keys()].filter((key) => after.has(key));
	const added = [...after.keys()].filter((key) => !before.has(key));
	const expected = [...kept, ...added];
	return [...after.keys()].some((key, index) => key !== expected[index]);
}
