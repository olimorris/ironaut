import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { ACCESS_LEVELS } from '#lib/server/oauth/scopes.ts';
import Page from './+page.svelte';

/** What the page shows, without Svelte's markers. */
function show(data: object = {}, form: object | null = null) {
	const shown = {
		appName: 'Claude',
		returnsTo: 'claude.ai',
		username: 'Ann',
		accessLevels: ACCESS_LEVELS,
		twoFactor: false,
		query: '',
		...data
	};
	const { body } = render(Page, { props: { data: shown, form } as never });
	return body.replace(/<!--.*?-->/g, '').replace(/\s+/g, ' ');
}

/** Each level's scope, and whether it's selected. */
const levelsIn = (body: string) =>
	[...body.matchAll(/<input[^>]*type="radio"[^>]*>/g)].map(([input]) => [
		/value="([^"]*)"/.exec(input)![1],
		input.includes(' checked')
	]);

test('offers exactly two levels, with Read only selected first', () => {
	expect(levelsIn(show())).toEqual([
		['ironaut:read', true],
		['ironaut:read ironaut:propose', false]
	]);
});

test('keeps the level that was picked when the password was wrong', () => {
	const scope = 'ironaut:read ironaut:propose';
	const body = show({}, { scope, problems: { password: "That isn't your password." } });

	expect(levelsIn(body)).toEqual([
		['ironaut:read', false],
		[scope, true]
	]);
	expect(body).toContain("That isn't your password.");
});

test("says for both levels that the app can't approve a change to the setup", () => {
	const [readOnly, readAndPropose] = ACCESS_LEVELS.map(({ meaning }) => meaning);

	expect(readOnly).toContain("it can't approve a change to your setup");
	expect(readAndPropose).toContain('They do nothing until you approve them in Ironaut.');
	expect(readAndPropose).toContain("It can't approve them itself.");
	expect(show()).toContain(readOnly);
	expect(show()).toContain(readAndPropose);
});

test('says that Read and propose adds exercises and workouts without waiting for approval', () => {
	const [readOnly, readAndPropose] = ACCESS_LEVELS.map(({ meaning }) => meaning);
	const addsStraightAway =
		'It can also add exercises and log workouts, and both take effect straight away.';

	expect(readAndPropose).toContain(addsStraightAway);
	expect(readOnly).not.toContain(addsStraightAway);
	expect(show()).toContain(addsStraightAway);
});

test('says who is asking, whose account it is and where the person goes next', () => {
	const body = show();

	expect(body).toContain('Let Claude use Ironaut?');
	expect(body).toContain('>Ann<');
	expect(body).toContain('>claude.ai<');
	expect(body).toContain('What it reads is sent to the company that runs its AI.');
});

test.each([
	[true, "Only allow this if you've just added Ironaut in your own Gemini"],
	[false, 'Only allow this if you started it yourself, in Gemini.']
])("an app named Gemini gets Gemini's warning only if its ID is: %s", (isGemini, sentence) => {
	const body = show({ appName: 'Gemini', isGemini });

	expect(body.match(/Only allow this if/g)).toHaveLength(1);
	expect(body).toContain(sentence);
	expect(body.includes('If someone sent you the link, press Refuse.')).toBe(isGemini);
});

test.each([false, true])('asks for a code only from someone with 2FA on: %s', (twoFactor) => {
	const body = show({ twoFactor });

	expect(body).toContain('Your password');
	expect(body.includes('name="code"')).toBe(twoFactor);
});
