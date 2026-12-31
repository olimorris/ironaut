/** Whether the open page can reach the server. Only the browser changes it. */
export const connection = $state({
	isOffline: false,
	/** Set while a workout is open on an offline page, which opening the page again would reset. */
	keepPageOpen: false
});

/**
 * Opens a page again, at the same address. It isn't reloaded, because that could send a form a second
 * time. A query that starts with a slash is the form's, so it's left out.
 */
export function openAgain({ pathname, search }: Pick<URL, 'pathname' | 'search'>) {
	location.replace(pathname + (isFormAction(search) ? '' : search));
}

export const isFormAction = (search: string) => search.startsWith('?/');
