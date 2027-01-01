// What the import page sends to its actions. The file is sent compressed, because a few years of
// workouts are bigger than the server's limit on a request (2M with Docker), and compress to about
// a tenth. Runs in the browser and on the server.

import type { WeightUnit } from '#lib/weight.ts';
import type { ExerciseChoice } from '#lib/server/strong/index.ts';

/** The biggest file that's read. It also caps what the server expands an upload to. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** The most that's sent: under the 2M limit, with room for the form around it. */
export const MAX_SENT_BYTES = 1_900_000;

export const TOO_BIG =
	'This file is too big to send to your Ironaut server. In a spreadsheet, split it into smaller ' +
	'files that each keep the heading row and whole workouts, then import them one at a time.';

export interface Upload {
	/** The file's text. */
	text: string;
	unit: WeightUnit;
	/** Such as "Europe/Oslo", for the file's local times. */
	timeZone: string;
	/** What to do with each exercise name in the file. */
	choices: ReadonlyMap<string, ExerciseChoice>;
}

const compress = (text: string) =>
	new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob();

/** The form to send, or undefined if it's too big to. */
export async function toForm({ text, unit, timeZone, choices }: Upload) {
	const file = await compress(text);
	// As pairs, because a Strong name could be any text, such as "__proto__".
	const choicesJson = JSON.stringify([...choices]);
	if (file.size + new Blob([choicesJson]).size > MAX_SENT_BYTES) return undefined;

	const form = new FormData();
	form.set('file', file, 'strong.csv.gz');
	form.set('unit', unit);
	form.set('timeZone', timeZone);
	form.set('choices', choicesJson);
	return form;
}
