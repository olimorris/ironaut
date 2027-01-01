import { deserialize } from '$app/forms';
import type { ImportCounts } from '#lib/server/strong/index.ts';
import { TOO_BIG, toForm, type Upload } from './upload.ts';

export type Preview = {
	counts: ImportCounts;
	/** As "2026-11-28". Undefined when nothing would be added. */
	firstDate?: string;
	lastDate?: string;
	/** The names of the exercises that would be added. */
	newExercises: string[];
};

export type Imported = {
	counts: ImportCounts;
};

const NO_ANSWER =
	"Ironaut couldn't be reached. Your file and choices are still here. Check your connection, " +
	'then try again.';

/** Sends the upload to one of the page's actions. A problem is a whole sentence to show. */
export async function send<Reply extends Preview | Imported>(
	action: 'preview' | 'import',
	upload: Upload
): Promise<{ reply: Reply } | { problem: string }> {
	const body = await toForm(upload);
	if (!body) return { problem: TOO_BIG };

	let status: number;
	let text: string;
	try {
		const response = await fetch(`?/${action}`, {
			method: 'POST',
			body,
			headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
		});
		status = response.status;
		text = await response.text();
	} catch {
		return { problem: NO_ANSWER };
	}
	if (status === 413) return { problem: TOO_BIG };

	let result;
	try {
		result = deserialize<Reply, { problem: string }>(text);
	} catch {
		// Something in between answered, such as a proxy that can't reach the server.
		return { problem: NO_ANSWER };
	}
	if (result.type === 'success') return { reply: result.data! };
	if (result.type === 'failure') return { problem: result.data!.problem };
	if (result.type === 'redirect') {
		// Their sign-in has ended.
		location.assign(result.location);
		return { problem: 'Sign in again, then choose the file again.' };
	}
	return {
		problem:
			'Something went wrong on the server. Your file and choices are still here, so try again.'
	};
}
