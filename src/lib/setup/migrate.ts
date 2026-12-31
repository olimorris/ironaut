import { formatMigrations } from './migrations';
import { setupSchema } from './schema';
import type { SetupError } from './setup-error';

/** The value of `schema` in a setup that's in the current format. */
export const currentFormat: string = setupSchema.shape.schema.value;

/** `setup` still has to be checked with `validateSetup`. */
export type SetupMigration = { ok: true; setup: unknown } | { ok: false; errors: SetupError[] };

/**
 * Changes a setup to the current format, one format at a time. A setup that's already in it is
 * returned as it is. The setup passed in is never changed.
 */
export function migrateSetup(input: unknown): SetupMigration {
	const format = (input as { schema?: unknown } | null | undefined)?.schema;
	if (format === currentFormat) return { ok: true, setup: input };

	const firstStep = formatMigrations.findIndex(({ from }) => from === format);
	if (firstStep === -1) {
		return { ok: false, errors: [{ path: 'schema', message: describeUnknownFormat(format) }] };
	}

	let setup = structuredClone(input) as Record<string, unknown>;
	for (const [index, { from, migrate }] of formatMigrations.entries()) {
		if (index < firstStep) continue;
		const to = formatMigrations[index + 1]?.from ?? currentFormat;
		try {
			setup = { ...migrate(setup), schema: to };
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			const message = `Couldn't be changed from ${from} to ${to}: ${reason}`;
			return { ok: false, errors: [{ path: '', message }] };
		}
	}
	return { ok: true, setup };
}

function describeUnknownFormat(format: unknown): string {
	if (format === undefined) return 'Missing required field';
	const known = [...formatMigrations.map(({ from }) => from), currentFormat];
	const knownList = known.map((name) => JSON.stringify(name)).join(', ');
	return `Unknown format ${JSON.stringify(format)}. This version of Ironaut knows ${knownList}`;
}
