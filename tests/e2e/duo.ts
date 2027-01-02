// The folding iPhone Duo in headless Chrome: its positions, and what has to hold on a screen in each.

const STRIP = { right: 84, bottom: 34 };

/** Each position's page size, safe areas and layout, as measured on a real Duo. */
export const DUO_POSITIONS = {
	closed: { width: 466, height: 678, insets: STRIP, layout: 'column', side: '' },
	split: { width: 951, height: 669, insets: STRIP, layout: 'split', side: '' },
	upright: {
		width: 669,
		height: 869,
		insets: { top: 82, bottom: 34 },
		layout: 'upright',
		side: ''
	},
	leftHalf: { width: 469, height: 669, insets: { bottom: 34 }, layout: 'column', side: 'left' },
	rightHalf: { width: 469, height: 669, insets: STRIP, layout: 'column', side: '' }
};

export type DuoPosition = keyof typeof DUO_POSITIONS;

export const ALL_DUO_POSITIONS = Object.keys(DUO_POSITIONS) as DuoPosition[];

/**
 * Runs in the page. Lists what doesn't fit: anything that scrolls sideways or is past a side, a
 * control that can't be scrolled into view uncovered, and navigation that's where it shouldn't be.
 * While a panel is open, only the panel is looked at.
 */
export function findProblems(position: (typeof DUO_POSITIONS)[DuoPosition]): string[] {
	const problems: string[] = [];
	const dialog = document.querySelector('dialog[open]');
	const root = dialog ?? document.body;
	const strip = document.querySelector('.side-column');
	// During a workout its bar is in the strip, in place of the navigation.
	const isStripLayout = position.layout === 'column' || position.layout === 'split';
	const barInStrip = isStripLayout ? document.querySelector('.workout-bar') : null;
	const hasStrip = (strip?.checkVisibility() ?? false) || barInStrip !== null;
	const room = Object.assign({ top: 0, right: 0, bottom: 0, left: 0 }, position.insets);
	// iOS makes no room for the strip in the left half, so the page does.
	if (position.side === 'left' && hasStrip) room.left = 84;

	const describe = (element: Element) =>
		`${element.tagName.toLowerCase()} "${(element.getAttribute('aria-label') ?? element.textContent).trim().slice(0, 40)}"`;
	const isShown = (element: Element) =>
		element.checkVisibility({ visibilityProperty: true }) &&
		!element.closest('.visually-hidden, [inert], .side-column, #svelte-announcer') &&
		element.getBoundingClientRect().width >= 2;

	const pageWidth = document.scrollingElement!.scrollWidth;
	if (pageWidth > innerWidth) problems.push(`the page scrolls sideways to ${pageWidth}px`);

	for (const element of root.querySelectorAll('*')) {
		if (!isShown(element) || element.closest('svg') || element.matches('input, textarea')) continue;
		const { overflowX } = getComputedStyle(element);
		if (overflowX !== 'visible' && element.scrollWidth > element.clientWidth + 1) {
			problems.push(`scrolls sideways: ${describe(element)}`);
		}
		const { left, right } = element.getBoundingClientRect();
		const holdsWords = [...element.childNodes].some(
			(node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim()
		);
		const isWords = holdsWords || element.matches('a, button, svg');
		if (isWords && !element.closest('option') && !barInStrip?.contains(element)) {
			if (left < room.left - 0.5 || right > innerWidth - room.right + 0.5) {
				problems.push(`past a side: ${describe(element)}`);
			}
		}
	}

	for (const control of root.querySelectorAll('a[href], button, input, select, summary')) {
		if (!isShown(control)) continue;
		control.scrollIntoView({ block: 'center' });
		const box = control.getBoundingClientRect();
		if (box.top < room.top - 0.5 || box.bottom > innerHeight - room.bottom + 0.5) {
			problems.push(`off the screen: ${describe(control)}`);
		}
		const isCovered = [0.15, 0.5, 0.85].some((down) => {
			const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height * down);
			return !control.contains(top) && top?.closest('label')?.control !== control;
		});
		if (isCovered) problems.push(`covered: ${describe(control)}`);
	}
	window.scrollTo(0, 0);

	if (hasStrip) {
		const controls = [strip, barInStrip].flatMap((holder) => [
			...(holder?.querySelectorAll('a, button') ?? [])
		]);
		for (const control of controls.filter((control) => control.checkVisibility())) {
			const { top, left, right } = control.getBoundingClientRect();
			if (top < 182) problems.push(`in the top of the strip: ${describe(control)}`);
			if (position.side === 'left' ? right > 84 : left < innerWidth - 84) {
				problems.push(`outside the strip: ${describe(control)}`);
			}
		}
	}
	if (position.layout === 'split' && document.querySelector('.sidebar')?.checkVisibility()) {
		problems.push('the desktop sidebar shows');
	}
	return problems;
}
