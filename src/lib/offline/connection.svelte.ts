import type { BeforeNavigate } from '$app/navigation';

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

/** Stays set, because the page goes once the server answers. If it doesn't, links open full pages. */
let isOpeningAgain = false;

/**
 * Opens a page again, at the same address. It isn't reloaded, because that could send a form a second
 * time. A query that starts with a slash is the form's, so it's left out.
 */
export function openAgain({ pathname, search }: Pick<URL, 'pathname' | 'search'>) {
	isOpeningAgain = true;
	location.replace(pathname + (isFormAction(search) ? '' : search));
}

/**
 * Call before each navigation within the app. While a page is being opened again, its reply would
 * replace whatever SvelteKit had opened meanwhile. So this loads the chosen page in full, which makes
 * the browser drop the other one.
 */
export function openChosenPageInstead({ type, to, cancel }: BeforeNavigate) {
	// Going back or forward already makes the browser drop it.
	if (!isOpeningAgain || !to || type === 'popstate') return;
	cancel();
	location.assign(to.url);
}

export const isFormAction = (search: string) => search.startsWith('?/');
