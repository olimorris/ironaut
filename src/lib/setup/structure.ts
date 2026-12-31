import type { z } from 'zod';
import { formatPath, type PathSegment, type SetupError } from './setup-error';

type Issue = z.core.$ZodIssue;

const TYPE_NAMES: Record<string, string> = {
	string: 'text',
	number: 'a number',
	int: 'a whole number',
	boolean: 'true or false',
	array: 'a list',
	tuple: 'a list',
	object: 'an object',
	record: 'an object'
};

/** Words an issue for the person or agent fixing it. Returns undefined to keep Zod's own message. */
export function describeIssue(issue: z.core.$ZodRawIssue): string | undefined {
	if (issue.input === undefined) {
		return 'Missing required field';
	}
	switch (issue.code) {
		case 'invalid_type':
			return `Must be ${TYPE_NAMES[issue.expected] ?? issue.expected}`;
		case 'invalid_value': {
			const allowed = issue.values.map((value) => JSON.stringify(value)).join(', ');
			return issue.values.length === 1 ? `Must be ${allowed}` : `Must be one of ${allowed}`;
		}
		case 'too_small':
			return describeTooSmall(issue);
		case 'too_big':
			return issue.inclusive
				? `Must be ${issue.maximum} or less`
				: `Must be below ${issue.maximum}`;
	}
}

function describeTooSmall(issue: z.core.$ZodRawIssue<z.core.$ZodIssueTooSmall>): string {
	if (issue.origin === 'string') {
		return 'Must not be empty';
	}
	if (issue.origin === 'array') {
		return `Must have at least ${issue.minimum} item`;
	}
	return issue.inclusive ? `Must be ${issue.minimum} or more` : `Must be above ${issue.minimum}`;
}

/** Turns Zod's issues into errors that each name one field. */
export function toSetupErrors(
	issues: readonly Issue[],
	parentPath: readonly PathSegment[] = []
): SetupError[] {
	return issues.flatMap((issue) => {
		const path = [...parentPath, ...(issue.path as PathSegment[])];

		if (issue.code === 'unrecognized_keys') {
			return issue.keys.map((key) => ({
				path: formatPath([...path, key]),
				message: 'Unknown field'
			}));
		}

		if (issue.code === 'invalid_union') {
			const intendedOption = issue.errors.find(isRightKindOfValue);
			if (intendedOption) {
				return toSetupErrors(intendedOption, path);
			}
		}

		return [{ path: formatPath(path), message: issue.message }];
	});
}

/**
 * Whether a value was the right kind for this option of a union, with a mistake further in.
 * `{ "reduce": 200 }` is meant as a reduction, so its error belongs on `reduce`.
 */
function isRightKindOfValue(optionIssues: readonly Issue[]): boolean {
	return (
		optionIssues.length > 0 &&
		optionIssues.every(
			(issue) =>
				issue.path.length > 0 || (issue.code !== 'invalid_type' && issue.code !== 'invalid_value')
		)
	);
}

/** The parts of a setup whose keys are names chosen by the setup's author. */
const NAMED_PARTS = [['programme', 'days'], ['warmups'], ['progression'], ['voice']];

/** Zod drops a `__proto__` key without an error, so the setup would lose that entry silently. */
export function findDroppedKeys(input: unknown): SetupError[] {
	return NAMED_PARTS.filter((path) => {
		const part = path.reduce<unknown>(
			(parent, key) => (parent as Record<string, unknown> | null | undefined)?.[key],
			input
		);
		return part !== undefined && part !== null && Object.hasOwn(part, '__proto__');
	}).map((path) => ({
		path: formatPath([...path, '__proto__']),
		message: "This name can't be used. Choose another"
	}));
}
