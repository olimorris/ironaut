import { z } from 'zod';
import { badInput, readJson } from '../equipment/requests.ts';
import { parseInput } from '../exercises/input.ts';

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

/** A revision number or proposal ID from a URL. Undefined if it can't be one. */
export function parseWholeNumber(text: string): number | undefined {
	return /^[1-9]\d*$/.test(text) ? Number(text) : undefined;
}
