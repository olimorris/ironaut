import { enhance, type ActionResult } from '$app/forms';

interface Options {
	/** Whether to empty the form once it's gone through. */
	reset?: boolean;
	/** Called before the form is sent. */
	onsend?: () => void;
	/** Called when the reply is in, or when the server couldn't be reached. */
	onend: (outcome: { wasLost: boolean }) => void;
}

/**
 * Sends a form without reloading the page. If a field comes back with an error, it's focused. If the
 * server can't be reached, the page stays as it is, with what was typed.
 */
export const sendForm = ({ reset = true, onsend, onend }: Options) =>
	enhance(({ formElement }) => {
		onsend?.();
		return async ({ result, update }) => {
			if (wasLost(result)) {
				onend({ wasLost: true });
				return;
			}
			await update({ reset });
			onend({ wasLost: false });
			formElement.querySelector<HTMLElement>('[aria-invalid]')?.focus();
		};
	});

/** Whether the server couldn't be reached. An error from Ironaut itself has a status. */
const wasLost = (result: ActionResult) => result.type === 'error' && result.status === undefined;
