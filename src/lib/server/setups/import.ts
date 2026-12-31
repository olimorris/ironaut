// Turns a setup file exported from another server into a proposal. The file comes from a stranger,
// so nothing in it is trusted. Nothing else is saved until the person approves the proposal.

import { z } from 'zod';
import {
	migrateSetup,
	replaceExerciseIds,
	SETUP_EXPORT_FORMAT,
	setupExportSchema,
	usedExerciseIds,
	validateSetup,
	type Setup,
	type SetupError
} from '../../setup/index.ts';
import type { Db } from '../db/index.ts';
import { setupProposals } from '../db/schema.ts';
import { replaceTakenIds, type ImportedExercise } from '../exercises/imported.ts';
import { userExerciseIds } from '../exercises/index.ts';
import { newExerciseSchema, parseInput } from '../exercises/input.ts';
import { currentRevision, readProposal, type Proposal } from './index.ts';

/** 1 MB. */
export const MAX_SETUP_FILE_BYTES = 1_000_000;

/** A broken file can have thousands of mistakes, and the first few are enough to say what's wrong. */
const MAX_ERRORS_REPORTED = 20;

export interface ImportRefusal {
	reason: 'tooLarge' | 'notJson' | 'invalid';
	/** A sentence to show the person. */
	message: string;
	/** Each mistake in the file, when `reason` is `invalid`. */
	errors: SetupError[];
}

export const tooLargeRefusal: ImportRefusal = {
	reason: 'tooLarge',
	message: 'That file is too large. A setup file can be 1 MB at most.',
	errors: []
};

interface CheckedFile {
	/** In the current format. */
	setup: Setup;
	/** Only those the setup uses. */
	exercises: ImportedExercise[];
}

/** Saves one proposal against the person's current revision, or nothing if the file is refused. */
export function importSetup(
	db: Db,
	userId: number,
	file: Uint8Array
): { proposal: Proposal } | { refusal: ImportRefusal } {
	if (file.byteLength > MAX_SETUP_FILE_BYTES) return { refusal: tooLargeRefusal };

	return db.transaction(
		() => {
			const checked = checkFileSafely(file, userExerciseIds(db, userId));
			if ('refusal' in checked) return checked;

			const { exercises, newIds } = replaceTakenIds(db, userId, checked.exercises);
			const { id } = db
				.insert(setupProposals)
				.values({
					userId,
					baseRevision: currentRevision(db, userId).revision,
					setup: replaceExerciseIds(checked.setup, newIds),
					importedExercises: exercises
				})
				.returning({ id: setupProposals.id })
				.get();
			return { proposal: readProposal(db, userId, id)! };
		},
		{ behavior: 'immediate' }
	);
}

/** A file made to break the checks, such as one nested very deeply, is refused like any other. */
function checkFileSafely(
	file: Uint8Array,
	ownIds: ReadonlySet<string>
): CheckedFile | { refusal: ImportRefusal } {
	try {
		return checkFile(file, ownIds);
	} catch (error) {
		console.error("Couldn't check an imported setup file", error);
		return invalid("That file couldn't be checked, so it wasn't imported.");
	}
}

function checkFile(
	file: Uint8Array,
	ownIds: ReadonlySet<string>
): CheckedFile | { refusal: ImportRefusal } {
	const json = parseJson(file);
	if ('refusal' in json) return json;

	const format = (json.value as { format?: unknown } | null)?.format;
	if (format !== SETUP_EXPORT_FORMAT) return invalid(describeExportFormat(format));

	// The setup is checked after it's been migrated.
	const fileSchema = setupExportSchema.extend({ setup: z.unknown() });
	const parsed = parseInput(fileSchema, json.value);
	if ('errors' in parsed) return invalidFile(parsed.errors);

	const migrated = migrateFileSetup(parsed.value.setup);
	if ('refusal' in migrated) return migrated;

	const checkedExercises = checkExercises(parsed.value.exercises);
	if ('errors' in checkedExercises) return invalidFile(checkedExercises.errors);

	const { exercises } = checkedExercises;
	const knownIds = new Set([...ownIds, ...exercises.map(({ id }) => id)]);
	const validation = validateSetup(migrated.setup, knownIds);
	if (!validation.ok) return invalidFile(inSetup(validation.errors));

	const usedIds = usedExerciseIds(validation.setup);
	return { setup: validation.setup, exercises: exercises.filter(({ id }) => usedIds.has(id)) };
}

function parseJson(file: Uint8Array): { value: unknown } | { refusal: ImportRefusal } {
	let hasProtoKey = false;
	let value: unknown;
	try {
		const text = new TextDecoder('utf-8', { fatal: true }).decode(file);
		value = JSON.parse(text, (key, child) => {
			hasProtoKey ||= key === '__proto__';
			return child;
		});
	} catch {
		const message = "That file isn't JSON. Choose a setup file exported from Ironaut.";
		return { refusal: { reason: 'notJson', message, errors: [] } };
	}
	// The schemas would drop a field with this name instead of refusing it.
	if (hasProtoKey) return invalid("That file has a field named __proto__, which isn't allowed.");
	return { value };
}

function describeExportFormat(format: unknown): string {
	if (typeof format !== 'string') {
		return "That isn't a setup file exported from Ironaut.";
	}
	const shown = JSON.stringify(format.slice(0, 50));
	return `This version of Ironaut doesn't know the export format ${shown}. It knows "${SETUP_EXPORT_FORMAT}". A newer version of Ironaut may have made the file.`;
}

function migrateFileSetup(setup: unknown): { setup: unknown } | { refusal: ImportRefusal } {
	// `migrateSetup` repeats an unknown format in its message, so only a short piece of text gets there.
	const format = (setup as { schema?: unknown } | null | undefined)?.schema;
	if (typeof format !== 'string' || format.length > 50) {
		return invalidFile([{ path: 'setup.schema', message: "Isn't a setup format Ironaut knows" }]);
	}
	const migration = migrateSetup(setup);
	if (migration.ok) return { setup: migration.setup };

	const isUnknownFormat = migration.errors.some(({ path }) => path === 'schema');
	const message = isUnknownFormat
		? "This version of Ironaut doesn't know that file's setup format. A newer version may have made it."
		: "That file's setup couldn't be changed to the current format.";
	return invalid(message, inSetup(migration.errors));
}

/** Holds each exercise to the rules for one that a person adds by hand. */
function checkExercises(
	listed: readonly ImportedExercise[]
): { exercises: ImportedExercise[] } | { errors: SetupError[] } {
	const exercises: ImportedExercise[] = [];
	const errors: SetupError[] = [];
	const seenIds = new Set<string>();
	for (const [index, { id, ...fields }] of listed.entries()) {
		const path = `exercises[${index}]`;
		if (seenIds.has(id)) {
			errors.push({ path: `${path}.id`, message: 'Listed twice' });
		}
		seenIds.add(id);

		// The request ID only matters when adding, and isn't part of the file.
		const parsed = parseInput(newExerciseSchema, { ...fields, requestId: 'import' });
		if ('errors' in parsed) {
			for (const error of parsed.errors) {
				errors.push({ path: `${path}.${error.path}`, message: error.message });
			}
			continue;
		}
		const { name, equipment, mainMuscles, secondaryMuscles } = parsed.value;
		exercises.push({ id, name, equipment, mainMuscles, secondaryMuscles });
	}
	return errors.length > 0 ? { errors } : { exercises };
}

const inSetup = (errors: readonly SetupError[]) =>
	errors.map(({ path, message }) => ({ path: path ? `setup.${path}` : 'setup', message }));

function invalid(message: string, errors: SetupError[] = []): { refusal: ImportRefusal } {
	return {
		refusal: { reason: 'invalid', message, errors: errors.slice(0, MAX_ERRORS_REPORTED) }
	};
}

const invalidFile = (errors: SetupError[]) =>
	invalid("That file isn't a valid setup, so it wasn't imported.", errors);
