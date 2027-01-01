// What the Clear data form has to say before anything is deleted. The page and its action both check it.

import type { WhatToClear } from '#lib/server/training-data/clear.ts';

export const CHOICES = [
	{ value: 'onlyWorkouts', label: 'Only workouts' },
	{ value: 'allTrainingData', label: 'All training data' }
] satisfies [{ value: WhatToClear; label: string }, { value: WhatToClear; label: string }];

export const CONFIRMATION_WORD = 'clear';

/** Capitals and spaces around the word don't matter, because phones add them. */
export const isConfirmationWord = (typed: string) =>
	typed.trim().toLowerCase() === CONFIRMATION_WORD;
