import { setupSchema } from '#lib/setup/schema.ts';
import { drawableComponents } from './registry.ts';
import type { ComponentEntry, ComponentName } from './types.ts';

const entrySchema = setupSchema.shape.screens.shape.workout.element;

/** What a person must always be able to do, or they can't log a set. */
type Essential = 'weight' | 'reps' | 'save';

const DEFAULT_CONTROLS: Record<Essential, ComponentEntry> = {
	weight: { component: 'weight-stepper' },
	reps: { component: 'rep-stepper' },
	save: { component: 'done-button' }
};

export interface PlannedComponent {
	/** Stays the same while the entry does, so moving an entry keeps what's typed in it. */
	key: string;
	entry: ComponentEntry;
}

export interface ScreenPlan {
	top: PlannedComponent[];
	inline: PlannedComponent[];
	bottom: PlannedComponent[];
	targetEditsWeight: boolean;
}

/**
 * Works out what to draw from a setup's `screens.workout`, which can be anything at all. Entries
 * that can't be drawn are left out, and a control that's needed to log a set is added if missing.
 */
export function planScreen(workout: unknown): ScreenPlan {
	const entries = addMissingControls(readEntries(workout).filter(isDrawn));
	const planned = withKeys(entries);
	const at = (position: 'top' | 'inline' | 'bottom') =>
		planned.filter(({ entry }) => positionOf(entry) === position);

	return {
		top: at('top'),
		inline: at('inline'),
		bottom: at('bottom'),
		targetEditsWeight: !entries.some(({ component }) => component === 'weight-stepper')
	};
}

/**
 * The key of the part the load picture is drawn above: the first weight control that hasn't thrown,
 * or else the one drawn in place of those that did.
 */
export function loadPictureKey(
	plan: ScreenPlan,
	allThrownKeys: readonly string[]
): string | undefined {
	const controls = controlsFor('weight', plan);
	const working = controls.find(({ key }) => !allThrownKeys.includes(key));
	return working?.key ?? (controls[0] && replacementKey(controls[0].key));
}

/**
 * The control to draw in place of one that threw, or undefined when the person can manage without:
 * it wasn't needed to log a set, or another on the screen does the same.
 */
export function replacementFor(
	thrown: PlannedComponent,
	plan: ScreenPlan,
	allThrownKeys: readonly string[]
): PlannedComponent | undefined {
	const essential = essentialOf(thrown.entry, plan.targetEditsWeight);
	if (!essential) {
		return undefined;
	}
	const sameJob = controlsFor(essential, plan);
	const anotherWorks = sameJob.some(
		({ key }) => key !== thrown.key && !allThrownKeys.includes(key)
	);
	// When several threw, only the first is replaced.
	if (anotherWorks || sameJob[0].key !== thrown.key) {
		return undefined;
	}
	return { key: replacementKey(thrown.key), entry: DEFAULT_CONTROLS[essential] };
}

/** The controls on the screen that do this job, in the order they're drawn. */
function controlsFor(essential: Essential, plan: ScreenPlan): PlannedComponent[] {
	return [...plan.top, ...plan.inline, ...plan.bottom].filter(
		({ entry }) => essentialOf(entry, plan.targetEditsWeight) === essential
	);
}

const replacementKey = (thrownKey: string) => `${thrownKey} replacement`;

/**
 * The full reps a set starts at, for the caller to put in `values.reps`. Null when the setup starts
 * at the reps to aim for and there's no aim.
 */
export function startingReps(workout: unknown, aimReps: number | null): number | null {
	const repStepper = readEntries(workout).find((entry) => entry.component === 'rep-stepper');
	const start = repStepper?.start ?? 'aimReps';
	return start === 'aimReps' ? aimReps : start;
}

function readEntries(workout: unknown): ComponentEntry[] {
	if (!Array.isArray(workout)) {
		return [];
	}
	return workout.flatMap((entry) => {
		const result = entrySchema.safeParse(entry);
		return result.success ? [result.data] : [];
	});
}

function isDrawn(entry: ComponentEntry): boolean {
	const isHidden = 'shown' in entry && entry.shown === false;
	return !isHidden && drawableComponents[entry.component] !== undefined;
}

function positionOf(entry: ComponentEntry) {
	return ('position' in entry && entry.position) || 'inline';
}

function essentialOf(entry: ComponentEntry, targetEditsWeight: boolean): Essential | undefined {
	switch (entry.component) {
		case 'weight-stepper':
			return 'weight';
		case 'target':
			return targetEditsWeight ? 'weight' : undefined;
		case 'rep-stepper':
			return 'reps';
		case 'done-button':
			return 'save';
	}
}

/** Adds what's missing where a person would look for it: weight, then reps, then done. */
function addMissingControls(entries: ComponentEntry[]): ComponentEntry[] {
	const has = (...names: ComponentName[]) =>
		entries.some(({ component }) => names.includes(component));
	let complete = entries;

	if (!has('weight-stepper', 'target')) {
		complete = insertBefore(complete, DEFAULT_CONTROLS.weight, ['rep-stepper', 'done-button']);
	}
	if (!has('rep-stepper')) {
		complete = insertBefore(complete, DEFAULT_CONTROLS.reps, ['done-button']);
	}
	if (!has('done-button')) {
		complete = [...complete, DEFAULT_CONTROLS.save];
	}
	return complete;
}

/** Inserts before the first of `names` that's drawn inline, or at the end when there's none. */
function insertBefore(
	entries: ComponentEntry[],
	added: ComponentEntry,
	names: ComponentName[]
): ComponentEntry[] {
	const index = entries.findIndex(
		(entry) => names.includes(entry.component) && positionOf(entry) === 'inline'
	);
	return index === -1 ? [...entries, added] : entries.toSpliced(index, 0, added);
}

function withKeys(entries: ComponentEntry[]): PlannedComponent[] {
	const timesSeen = new Map<string, number>();
	return entries.map((entry) => {
		const text = JSON.stringify(entry);
		const count = (timesSeen.get(text) ?? 0) + 1;
		timesSeen.set(text, count);
		return { key: `${text} ${count}`, entry };
	});
}
