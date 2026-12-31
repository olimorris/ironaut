import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { badInput, errorReply, readJson } from '../equipment/requests.ts';
import { parseInput } from '../exercises/input.ts';
import { MAX_SETUP_FILE_BYTES, tooLargeRefusal, type ImportRefusal } from './import.ts';

/** `validateSetup` checks the setup itself. */
const newProposalSchema = z.strictObject({
	setup: z.unknown(),
	baseRevision: z.int().min(1)
});

/** The proposal in a request's body, or the reply to send if it can't be read. */
export async function readNewProposal(
	request: Request
): Promise<{ proposal: z.infer<typeof newProposalSchema> } | { refusal: Response }> {
	const body = await readJson(request);
	if ('refusal' in body) return body;

	const parsed = parseInput(newProposalSchema, body.value);
	if ('value' in parsed) return { proposal: parsed.value };

	const [{ path, message }] = parsed.errors;
	const problem = path
		? { field: path, message }
		: { field: 'body', message: 'Send a JSON object.' };
	return { refusal: badInput(problem) };
}

const REFUSAL_STATUS = { tooLarge: 413, notJson: 400, invalid: 422 } as const;

/** The reply to a setup file that can't be imported. */
export function refusedImport({ reason, message, errors }: ImportRefusal) {
	const status = REFUSAL_STATUS[reason];
	if (reason === 'notJson') return badInput({ field: 'body', message });
	return json({ message, errors }, { status });
}

/**
 * The bytes of a setup file sent as a request's body. Reading stops once it's over the size limit,
 * so that a huge body is never held in memory or parsed. The body isn't cancelled, because that
 * resets the connection before the reply arrives.
 */
export async function readSetupFileBody(
	request: Request
): Promise<{ file: Uint8Array } | { refusal: Response }> {
	const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
	if (type !== 'application/json') {
		return { refusal: errorReply(415, 'Send the body as application/json.') };
	}

	const chunks: Uint8Array[] = [];
	let size = 0;
	try {
		for await (const chunk of request.body?.values({ preventCancel: true }) ?? []) {
			size += chunk.byteLength;
			if (size > MAX_SETUP_FILE_BYTES) return { refusal: refusedImport(tooLargeRefusal) };
			chunks.push(chunk);
		}
	} catch (error) {
		// The server has its own limit on a request's size, and fails the read at that.
		if ((error as { status?: unknown }).status === 413) {
			return { refusal: refusedImport(tooLargeRefusal) };
		}
		return { refusal: badInput({ field: 'body', message: "The file didn't arrive in full." }) };
	}
	return { file: Buffer.concat(chunks) };
}

/** The setup file chosen in the form on the setups screen, or what to tell the person. */
export async function readSetupFileUpload(
	request: Request
): Promise<{ file: Uint8Array } | { refusal: ImportRefusal }> {
	let chosen: FormDataEntryValue | null;
	try {
		chosen = (await request.formData()).get('file');
	} catch (error) {
		if ((error as { status?: unknown }).status === 413) return { refusal: tooLargeRefusal };
		return { refusal: noFile };
	}
	// A browser sends an empty file with no name when none was chosen.
	if (!(chosen instanceof File) || chosen.name === '') return { refusal: noFile };
	if (chosen.size > MAX_SETUP_FILE_BYTES) return { refusal: tooLargeRefusal };
	return { file: new Uint8Array(await chosen.arrayBuffer()) };
}

const noFile: ImportRefusal = {
	reason: 'invalid',
	message: 'Choose a setup file to import.',
	errors: []
};

/** A revision number or proposal ID from a URL. Undefined if it can't be one. */
export function parseWholeNumber(text: string): number | undefined {
	return /^[1-9]\d*$/.test(text) ? Number(text) : undefined;
}
