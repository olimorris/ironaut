import type { ComponentEntry, ComponentName } from './types.ts';

type OptionValue<Option extends string> = {
	[Name in ComponentName]: ComponentEntry<Name> extends { [Key in Option]?: infer Value }
		? NonNullable<Value>
		: never;
}[ComponentName];

export type SizeName = OptionValue<'size'>;
export type ColourName = OptionValue<'colour'>;

interface SizeTokens {
	/** The height of buttons. */
	control: string;
	/** The number in a stepper. */
	number: string;
	/** The target, and the words on the done button. */
	words: string;
}

interface ColourTokens {
	surface: string;
	/** On `surface` and on `strip`, as is `quiet`. */
	text: string;
	quiet: string;
	/** What a stepper's number and buttons sit in. */
	strip: string;
	/** Minus, plus and the words on other controls, on `button`, `strip` or `surface`. */
	icon: string;
	button: string;
	/** The done button, its words, and the edge between it and the page. */
	fill: string;
	onfill: string;
	filledge: string;
}

// `Record` makes type checking fail when the setup format has a name that's missing here.

/** The tokens in `src/app.css` for each size a setup can name. */
export const sizeTokens: Record<SizeName, SizeTokens> = {
	small: {
		control: '--workout-small-control',
		number: '--workout-small-number',
		words: '--workout-small-words'
	},
	medium: {
		control: '--workout-medium-control',
		number: '--workout-medium-number',
		words: '--workout-medium-words'
	},
	large: {
		control: '--workout-large-control',
		number: '--workout-large-number',
		words: '--workout-large-words'
	}
};

/** The tokens in `src/app.css` for each colour a setup can name. */
export const colourTokens: Record<ColourName, ColourTokens> = {
	default: {
		surface: '--color-card',
		text: '--color-text',
		quiet: '--color-quiet',
		strip: '--color-track',
		icon: '--color-main',
		button: '--color-card',
		fill: '--color-action',
		onfill: '--color-onaction',
		filledge: '--color-actionedge'
	},
	accent: {
		surface: '--color-tint',
		text: '--color-text',
		quiet: '--color-quiet',
		strip: '--color-card',
		icon: '--color-main',
		button: '--color-tint',
		fill: '--color-main',
		onfill: '--color-card',
		filledge: '--color-main'
	},
	muted: {
		surface: '--color-bg',
		text: '--color-quiet',
		quiet: '--color-quiet',
		strip: '--color-track',
		icon: '--color-quiet',
		button: '--color-bg',
		fill: '--color-bg',
		onfill: '--color-quiet',
		filledge: '--color-field'
	}
};

/** Sets `--part-surface`, `--part-control` and the rest, which the components draw with. */
export function namedStyle(entry: { size?: SizeName; colour?: ColourName }): string {
	const tokens = {
		...sizeTokens[entry.size ?? 'medium'],
		...colourTokens[entry.colour ?? 'default']
	};
	return Object.entries(tokens)
		.map(([role, token]) => `--part-${role}: var(${token})`)
		.join('; ');
}
