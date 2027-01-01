/**
 * What was last saved, removed or restored, for the Workouts page to show. It's here because saving
 * closes the editor, which is a page of its own. Only the browser changes it.
 */
export const lastChange = $state<{
	/** Without a full stop, because `Notice` adds one if it says more. */
	current: { text: string; undoRevision?: number } | null;
}>({ current: null });
