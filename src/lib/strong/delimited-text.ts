/** One row of a file, which covers several lines when a quoted value holds line breaks. */
export interface Row {
	cells: string[];
	/** A quote was opened and never closed, so the rest of the file ended up in one cell. */
	hasUnclosedQuote: boolean;
}

/**
 * Splits text into rows and cells. A value in quotes can hold the separator, line breaks and quotes
 * written twice. The text's line breaks must be `\n`.
 */
export function* readRows(text: string, separator: string): Generator<Row> {
	let cells: string[] = [];
	let cell = '';
	let isQuoted = false;

	for (let index = 0; index < text.length; index++) {
		const character = text[index];
		if (isQuoted) {
			if (character !== '"') {
				cell += character;
			} else if (text[index + 1] === '"') {
				cell += '"';
				index++;
			} else {
				isQuoted = false;
			}
		} else if (character === '"' && cell === '') {
			isQuoted = true;
		} else if (character === separator) {
			cells.push(cell);
			cell = '';
		} else if (character === '\n') {
			yield { cells: [...cells, cell], hasUnclosedQuote: false };
			cells = [];
			cell = '';
		} else {
			cell += character;
		}
	}

	if (cells.length > 0 || cell !== '' || isQuoted) {
		yield { cells: [...cells, cell], hasUnclosedQuote: isQuoted };
	}
}
