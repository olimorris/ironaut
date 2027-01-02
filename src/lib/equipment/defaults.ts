// What's assumed until people say what they have. Neither is ever written to the database, so changing
// one here reaches everyone who hasn't entered their own.

/** What a barbell weighs on its own. */
export const DEFAULT_BAR_KG = 20;

/** The sizes of plate to load a barbell with, heaviest first. */
export const DEFAULT_PLATES_KG: readonly number[] = [25, 20, 15, 10, 5, 2.5, 1.25];
