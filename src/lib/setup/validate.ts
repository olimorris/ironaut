import { findReferenceErrors } from './references';
import { setupSchema, type Setup } from './schema';
import type { SetupError } from './setup-error';
import { describeIssue, findDroppedKeys, toSetupErrors } from './structure';

export type SetupValidation = { ok: true; setup: Setup } | { ok: false; errors: SetupError[] };

/**
 * Checks a setup and returns every mistake found. References are only checked once the structure is
 * right, so a setup with both kinds of mistake takes two passes to fix.
 *
 * @param exerciseIds every exercise the setup may use, built-in and custom
 */
export function validateSetup(input: unknown, exerciseIds: ReadonlySet<string>): SetupValidation {
	const parsed = setupSchema.safeParse(input, { error: describeIssue });
	const droppedKeys = findDroppedKeys(input);
	if (!parsed.success) {
		return { ok: false, errors: [...toSetupErrors(parsed.error.issues), ...droppedKeys] };
	}
	if (droppedKeys.length > 0) {
		return { ok: false, errors: droppedKeys };
	}

	const errors = findReferenceErrors(parsed.data, exerciseIds);
	return errors.length > 0 ? { ok: false, errors } : { ok: true, setup: parsed.data };
}
