export interface FormatMigration {
	/** The format it reads, such as `ironaut/1`. It writes the next one in the list. */
	from: string;
	/**
	 * Changes a setup to the next format. It's given a copy, so it can edit it. `schema` is set
	 * afterwards. The types in `schema.ts` only describe the current format, so don't use them here.
	 */
	migrate: (setup: Record<string, unknown>) => Record<string, unknown>;
}

/**
 * One entry for each earlier format, oldest first. The last one writes the current format. There has
 * only been one format so far. See the ADR on setup format changes before adding to this.
 */
export const formatMigrations: readonly FormatMigration[] = [];
