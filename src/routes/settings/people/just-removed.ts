/** Set only in the browser, just before it goes from the confirmation page to the People page. */
let justRemoved: string | undefined;

/** Records who was removed, for the People page to say. */
export function recordRemoved(username: string) {
	justRemoved = username;
}

/** Who was just removed, if anyone. Only the first call gets the name, so it's said once. */
export function takeRemoved() {
	const username = justRemoved;
	justRemoved = undefined;
	return username;
}
