import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';

/** The script in app.html that picks a folding phone's layout. */
const script = [
	...readFileSync('src/app.html', 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)
].find(([, code]) => code.includes('dataset.layout'))![1];

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
type Insets = Partial<typeof NO_INSETS>;

/** A page of a size, with safe areas, running the script. */
function open(width: number, height: number, insets: Insets = {}, installed = true) {
	const size = { width, height, ...NO_INSETS, ...insets };
	const dataset: { layout?: string; side?: string } = {};
	const scrollIntoView = vi.fn();
	const document = {
		documentElement: { dataset, append: () => {} },
		createElement: () => ({ style: {} }),
		activeElement: null as null | object
	};
	let resized = () => {};

	vi.stubGlobal('document', document);
	vi.stubGlobal('navigator', { standalone: installed });
	vi.stubGlobal('matchMedia', (query: string) => ({
		matches:
			!query.includes('display-mode') &&
			[...query.matchAll(/\((min|max)-(width|height): ([\d.]+)px\)/g)].every(
				([, end, side, px]) => {
					const length = size[side as 'width' | 'height'];
					return end === 'min' ? length >= Number(px) : length <= Number(px);
				}
			)
	}));
	vi.stubGlobal('getComputedStyle', () => ({
		paddingTop: `${size.top}px`,
		paddingRight: `${size.right}px`,
		paddingBottom: `${size.bottom}px`,
		paddingLeft: `${size.left}px`
	}));
	vi.stubGlobal('addEventListener', (_: string, listener: () => void) => (resized = listener));
	vi.stubGlobal('requestAnimationFrame', (run: () => void) => run());
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
		}
	);
	new Function(script)();

	return {
		/** The layout, and the side its strip is on. Nothing for the phone and desktop layouts. */
		layout: () => [dataset.layout, dataset.side].filter(Boolean).join(' '),
		scrollIntoView,
		resize(width: number, height: number, insets: Insets = {}) {
			Object.assign(size, { width, height, ...NO_INSETS, ...insets });
			resized();
		},
		type: () => (document.activeElement = { matches: () => true, scrollIntoView })
	};
}

afterEach(() => {
	vi.unstubAllGlobals();
});

const STRIP = { right: 84, bottom: 34 };
const LEFT_HALF = { bottom: 34 };
const UPRIGHT = { top: 82, bottom: 34 };

test.each([
	['closed', 466, 678, STRIP, 'column'],
	['open on its side', 951, 669, STRIP, 'split'],
	['open upright', 669, 869, UPRIGHT, 'upright'],
	['in the left half', 469, 669, LEFT_HALF, 'column left'],
	['in the right half', 469, 669, STRIP, 'column'],
	['on a desktop', 1280, 800, {}, ''],
	['an ordinary phone', 390, 844, { top: 47, bottom: 34 }, ''],
	['an ordinary phone on its side', 844, 390, { right: 47, bottom: 21, left: 47 }, '']
])('%s', (_, width, height, insets, layout) => {
	expect(open(width, height, insets).layout()).toBe(layout);
});

test.each([
	['closed', 382, 580, ''],
	['open on its side', 951, 585, ''],
	['open upright', 669, 867, 'upright']
])('a Safari tab %s has no strip', (_, width, height, layout) => {
	expect(open(width, height, {}, false).layout()).toBe(layout);
});

test('a Safari tab the size of the left half is a phone', () => {
	expect(open(469, 669, LEFT_HALF, false).layout()).toBe('');
});

test('the layout follows the phone as it folds and moves between halves', () => {
	const phone = open(466, 678, STRIP);

	phone.resize(951, 669, STRIP);
	expect(phone.layout()).toBe('split');
	phone.resize(669, 869, UPRIGHT);
	expect(phone.layout()).toBe('upright');
	phone.resize(469, 669, LEFT_HALF);
	expect(phone.layout()).toBe('column left');
	phone.resize(469, 669, STRIP);
	expect(phone.layout()).toBe('column');
	phone.resize(466, 678, STRIP);
	expect(phone.layout()).toBe('column');
});

test('swapping the halves of Split View moves the strip to the other side', () => {
	const phone = open(469, 669, STRIP);

	phone.resize(469, 669, LEFT_HALF);
	expect(phone.layout()).toBe('column left');
	phone.resize(469, 669, STRIP);
	expect(phone.layout()).toBe('column');
	phone.resize(469, 669, LEFT_HALF);
	expect(phone.layout()).toBe('column left');
});

describe('while typing', () => {
	test('unfolding with the keyboard up gives split, and scrolls the field into view', () => {
		const phone = open(466, 678, STRIP);
		phone.type();
		phone.resize(466, 380, STRIP);
		expect(phone.layout()).toBe('column');
		expect(phone.scrollIntoView).not.toHaveBeenCalled();

		phone.resize(951, 340, STRIP);

		expect(phone.layout()).toBe('split');
		expect(phone.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
	});

	test('the keyboard leaves the strip on the left', () => {
		const phone = open(469, 669, LEFT_HALF);
		phone.type();

		phone.resize(469, 380);

		expect(phone.layout()).toBe('column left');
	});

	test('an ordinary phone turned on its side does not get a strip', () => {
		const phone = open(390, 844, { top: 47, bottom: 34 });
		phone.type();

		phone.resize(844, 390, { right: 47, bottom: 21, left: 47 });

		expect(phone.layout()).toBe('');
	});
});
