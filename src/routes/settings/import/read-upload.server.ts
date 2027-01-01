import { gunzipSync } from 'node:zlib';
import { z } from 'zod';
import type { ExerciseChoice, StrongImportInput } from '#lib/server/strong/index.ts';
import { readStrongExport } from '#lib/strong/index.ts';
import { WEIGHT_UNITS } from '#lib/weight.ts';
import { MAX_FILE_BYTES, TOO_BIG } from './upload.ts';

/** `previewStrongImport` checks the exercise IDs and the new exercises themselves. */
const choiceSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('existing'), exerciseId: z.string() }),
	z.strictObject({ kind: z.literal('new'), exercise: z.looseObject({}) }),
	z.strictObject({ kind: z.literal('leaveOut') })
]);
const choicesSchema = z.array(z.tuple([z.string(), choiceSchema]));

type Refusal = { status: number; problem: string };

const NOT_SENT: Refusal = { status: 400, problem: "The file didn't arrive in full. Try again." };
const TOO_LARGE: Refusal = { status: 413, problem: TOO_BIG };

/** What `toForm` in `upload.ts` made, read back, or why it can't be. */
export async function readUpload(
	request: Request
): Promise<{ input: StrongImportInput } | Refusal> {
	let form: FormData;
	try {
		form = await request.formData();
	} catch (error) {
		// The server's own limit on a request's size fails the read with this.
		return (error as { status?: unknown }).status === 413 ? TOO_LARGE : NOT_SENT;
	}

	const file = form.get('file');
	const unit = WEIGHT_UNITS.find((unit) => unit === form.get('unit'));
	const choices = choicesSchema.safeParse(parseJson(form.get('choices')));
	if (!(file instanceof Blob) || !unit || !choices.success) return NOT_SENT;

	let text: string;
	try {
		const compressed = await file.arrayBuffer();
		text = gunzipSync(compressed, { maxOutputLength: MAX_FILE_BYTES }).toString('utf8');
	} catch (error) {
		return (error as { code?: unknown }).code === 'ERR_BUFFER_TOO_LARGE' ? TOO_LARGE : NOT_SENT;
	}

	const read = readStrongExport(text, unit);
	if (!read.ok) return { status: 400, problem: read.problem };

	return {
		input: {
			workouts: read.workouts,
			choices: new Map(choices.data as [string, ExerciseChoice][]),
			timeZone: String(form.get('timeZone'))
		}
	};
}

function parseJson(value: FormDataEntryValue | null): unknown {
	try {
		return JSON.parse(String(value));
	} catch {
		return undefined;
	}
}
