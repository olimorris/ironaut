/** Whether the open page can reach the server. Only the browser changes what's here. */
export const connection = $state({
	isOffline: false,
	/** Set while a workout is open on an offline page, which opening the page again would reset. */
	keepPageOpen: false
});

/** What `send.ts` last found out. */
export const sending = $state({
	/** Who the server said was signed in. Null for nobody, and undefined until it's asked. */
	signedInAccount: undefined as string | null | undefined,
	/** Goes up each time the server stores something that was waiting. */
	timesSent: 0,
	/** Goes up each time something is left waiting, though the server can be reached. */
	timesLeftWaiting: 0
});

/**
 * Opens a page again, at the same address. It isn't reloaded, because that could send a form a second
 * time. A query that starts with a slash is the form's, so it's left out.
 */
export function openAgain({ pathname, search }: Pick<URL, 'pathname' | 'search'>) {
	location.replace(pathname + (isFormAction(search) ? '' : search));
}

export const isFormAction = (search: string) => search.startsWith('?/');
