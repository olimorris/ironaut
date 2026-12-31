/** A mistake in a setup, with the path of the field to fix. */
export type SetupError = { path: string; message: string };

export type PathSegment = string | number;

/** Writes a path as `programme.days.push.exercises[0]`. The setup itself is an empty path. */
export function formatPath(segments: readonly PathSegment[]): string {
	return segments.reduce<string>((path, segment) => {
		if (typeof segment === 'number') {
			return `${path}[${segment}]`;
		}
		// A key with a dot or space in it would be ambiguous without quotes.
		if (!/^[\w-]+$/.test(segment)) {
			return `${path}[${JSON.stringify(segment)}]`;
		}
		return path === '' ? segment : `${path}.${segment}`;
	}, '');
}
