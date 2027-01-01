import type { Page } from 'puppeteer-core';

/** What the page shows and what's typed in it, for an error message. Never throws. */
export async function describeScreen(page: Page): Promise<string> {
	try {
		// Unlike `evaluate`, this carries on if another page opens meanwhile, and gives up on one that hangs.
		const screen = await page.waitForFunction(readTextAndFields, { timeout: 3_000 });
		return (await screen.jsonValue()) as string;
	} catch (error) {
		return `(it couldn't be read: ${error})`;
	}
}

/** Runs in the page. Null until it shows something. */
function readTextAndFields() {
	const text = document.body?.innerText;
	if (!text) return null;
	const fields = [...document.querySelectorAll('input')]
		.filter((field) => field.type !== 'password' && field.checkVisibility())
		.map((field) => `${field.labels?.[0]?.textContent.trim() || field.name}: "${field.value}"`);
	return `${text}\nFields: ${fields.join(', ') || 'none'}`;
}

/**
 * Opens an address and waits for the page's script, so that forms and buttons work. `readRequests`
 * returns every request that has reached the test's proxy, for the error if this fails.
 */
export async function openPage(page: Page, address: string, readRequests: () => string[]) {
	const countBefore = readRequests().length;
	try {
		await page.goto(address);
		// SvelteKit adds this once the page's script is running.
		await page.waitForSelector('#svelte-announcer');
	} catch (error) {
		const requests = readRequests();
		// The app may have started to open a page itself just before, which can cut this one off.
		const earlier = requests.slice(Math.max(0, countBefore - 10), countBefore);
		const since = requests.slice(countBefore);
		const details = [
			`Couldn't open ${address}: ${error}`,
			`The browser is at ${page.url()}`,
			`Requests that reached the proxy since: ${since.join(', ') || 'none'}`,
			`The last ones before that: ${earlier.join(', ') || 'none'}`,
			`On the screen:\n${await describeScreen(page)}`
		];
		throw new Error(details.join('\n'), { cause: error });
	}
}
