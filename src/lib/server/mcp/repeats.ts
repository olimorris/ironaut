/** What every tool that adds something takes and returns, so that a repeated call adds nothing. */
import { z } from 'zod';

export const requestId = z
	.string({ error: 'Send a new UUID' })
	// One way to write each ID, or a repeat in capitals would look new.
	.regex(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, 'Use a UUID in lowercase')
	.describe(
		"A new random UUID in lowercase for each thing you add. If you don't know whether a call " +
			'worked, send it again with the same requestId: nothing is added twice.'
	);

export const isRepeat = z
	.boolean()
	.describe(
		'True if an earlier call had this requestId. Then this call added nothing, and the rest of the ' +
			'reply is what the earlier one added. If you meant to add something else, use a new requestId.'
	);
