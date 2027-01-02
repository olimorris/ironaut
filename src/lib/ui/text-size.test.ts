import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const css = readFileSync('src/app.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// Chrome doesn't enlarge text as Safari on iPhone does, so this can only read the stylesheet.
test('the root element stops Safari enlarging text, and leaves zooming alone', () => {
	const root = css.match(/^html \{([^}]*)\}/m)![1];

	expect(root).toMatch(/(?<![\w-])-webkit-text-size-adjust: 100%;/);
	expect(root).toMatch(/(?<![\w-])text-size-adjust: 100%;/);
});
