// How each plate is drawn. The sizes are in px, and the colours are tokens from src/app.css
// (docs/style-guide.md, sections 2 and 5).

export type PictureSize = 'large' | 'small';

type TablePlate = {
	kg: number;
	heightPx: Record<PictureSize, number>;
	/** The end of its --color-plate-* token. */
	token: string;
};

/** The plates the style guide has a colour for, heaviest first. */
const TABLE_PLATES: TablePlate[] = [
	{ kg: 25, heightPx: { large: 106, small: 56 }, token: '25' },
	{ kg: 20, heightPx: { large: 106, small: 56 }, token: '20' },
	{ kg: 15, heightPx: { large: 91, small: 48 }, token: '15' },
	{ kg: 10, heightPx: { large: 76, small: 40 }, token: '10' },
	{ kg: 5, heightPx: { large: 57, small: 30 }, token: '5' },
	{ kg: 2.5, heightPx: { large: 46, small: 24 }, token: '2-5' },
	{ kg: 1.25, heightPx: { large: 38, small: 20 }, token: '1-25' }
];

/** For plates of 10 kg and over, and for lighter ones. */
const WIDTH_PX = { heavy: { large: 20, small: 12 }, light: { large: 13, small: 8 } };

/** Allows for binary rounding in a stored weight. */
const TOLERANCE_KG = 1e-6;

/**
 * A plate that isn't in the table, such as 0.5 kg or 45 lb, is drawn in the steel colour with the
 * size of the nearest one in it. Halfway between two, it takes the heavier one's size.
 */
export function plateLook(kg: number, size: PictureSize) {
	// The sort keeps the table's order for a tie, so the heavier plate stays first.
	const [nearest] = TABLE_PLATES.toSorted((a, b) => Math.abs(a.kg - kg) - Math.abs(b.kg - kg));
	const isInTable = Math.abs(nearest.kg - kg) < TOLERANCE_KG;
	const width = nearest.kg >= 10 ? WIDTH_PX.heavy : WIDTH_PX.light;
	const isNumbered = size === 'large' && kg >= 5 - TOLERANCE_KG;

	// --color-onplate-5 is the dark number colour in both themes, and reads well on steel.
	const numberToken = isInTable ? `--color-onplate-${nearest.token}` : '--color-onplate-5';

	return {
		widthPx: width[size],
		heightPx: nearest.heightPx[size],
		colourToken: isInTable ? `--color-plate-${nearest.token}` : '--color-steel',
		/** Null on a plate that has no number. */
		numberToken: isNumbered ? numberToken : null,
		/** The 5 kg plate is nearly white, so it needs an edge to show on a white page. */
		isPale: isInTable && nearest.kg === 5
	};
}
