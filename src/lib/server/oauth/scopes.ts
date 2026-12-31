/** Lets an app read the person's setup, workout history, equipment and exercises. */
export const READ = 'ironaut:read';

/**
 * Lets an app add exercises and log workouts, which take effect straight away, and suggest changes
 * to the person's setup. It's never given without `READ`. No scope lets an app approve a change to
 * the setup: only the person can, in Ironaut (ADR 0014).
 */
export const PROPOSE = 'ironaut:propose';

export const SCOPES: readonly string[] = [READ, PROPOSE];

/** Something a person can pick when they approve an app. */
export interface AccessLevel {
	/** The scopes it gives, with spaces between them. */
	scope: string;
	label: string;
	/** What it means, for the person deciding. */
	meaning: string;
}

/** The first is selected until the person picks another. */
export const ACCESS_LEVELS: readonly AccessLevel[] = [
	{
		scope: READ,
		label: 'Read only',
		meaning:
			"It can read your setup, workout history, equipment and exercises. It can't change anything, and it can't approve a change to your setup."
	},
	{
		scope: `${READ} ${PROPOSE}`,
		label: 'Read and propose',
		meaning:
			"It can also add exercises and log workouts, and both take effect straight away. It can suggest changes to your setup too. They do nothing until you approve them in Ironaut. It can't approve them itself."
	}
];

/** The scopes in a list like `ironaut:read other` that Ironaut has. */
export const knownScopes = (scope: string) =>
	scope.split(' ').filter((name) => SCOPES.includes(name));

function isWithin(level: AccessLevel, scope: string) {
	const asked = scope.split(' ');
	return level.scope.split(' ').every((name) => asked.includes(name));
}

/** What a person can pick for an app that asked for these scopes. It's never more than it asked. */
export const accessLevelsWithin = (scope: string) =>
	ACCESS_LEVELS.filter((level) => isWithin(level, scope));

/** What a connection with these scopes was allowed, in a few words. */
export const accessLevelLabel = (scope: string) =>
	accessLevelsWithin(scope).at(-1)?.label ?? 'Nothing allowed';
