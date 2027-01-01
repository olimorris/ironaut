import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Version from './Version.svelte';

const REPOSITORY = 'https://github.com/olimorris/ironaut';
const HASH = 'a7e03b1c9d2f4e6a8b0c1d3e5f7a9b1c3d5e7f90';

/** Each link's name as a screen reader says it, and its address. */
const linksOf = (commit: string | null, version = '1.2.3') =>
	[
		...render(Version, { props: { version, commit } }).body.matchAll(/<a\s([^>]*)>(.*?)<\/a>/gs)
	].map(([, attributes, inside]) => [
		attributes.match(/aria-label="([^"]*)"/)?.[1] ?? inside.replace(/<[^>]*>/g, '').trim(),
		attributes.match(/href="([^"]*)"/)?.[1]
	]);

const repository = ['Ironaut on GitHub', REPOSITORY];
const release = ['v1.2.3', `${REPOSITORY}/releases/tag/v1.2.3`];
const commit = ['a7e03b1', `${REPOSITORY}/commit/${HASH}`];

test('the icon links to the repository, the version to its release and the short hash to its commit', () => {
	expect(linksOf(HASH)).toEqual([repository, release, commit]);
});

test('without a commit, only the icon and version show', () => {
	expect(linksOf(null)).toEqual([repository, release]);
});

test('before the first release, only the icon and hash show', () => {
	expect(linksOf(HASH, '0.0.0')).toEqual([repository, commit]);
});

test('every link opens in a new tab, without sending the address of this server', () => {
	const { body } = render(Version, { props: { version: '1.2.3', commit: HASH } });
	const links = body.match(/<a\s[^>]*>/g)!;
	expect(links).toHaveLength(3);
	for (const link of links) {
		expect(link).toContain('target="_blank"');
		expect(link).toContain('rel="noreferrer"');
	}
});
