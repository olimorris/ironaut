// Deleting a person's training data. Only a signed-in person can do it, so this takes the request's
// cookies and checks the session itself. Don't make it take a user ID, and never import it from
// `/api/v1/` or `/mcp`, or an agent could delete someone's history. See the ADR on clearing training data.

import type { Cookies } from '@sveltejs/kit';
import { signedInUser } from '../auth/sessions.ts';
import type { Db } from '../db/index.ts';
import { deleteAllEquipment } from '../equipment/delete-all.ts';
import { deleteAllCustomExercises } from '../exercises/delete-all.ts';
import { deleteAllHistory } from '../history/delete-all.ts';
import { replaceAllSetupsWithDefault } from '../setups/delete-all.ts';

/**
 * - `onlyWorkouts`: workouts, their sets and the sets' edit logs
 * - `allTrainingData`: also setups, proposals, equipment and added exercises
 */
export type WhatToClear = 'onlyWorkouts' | 'allTrainingData';

/**
 * Deletes the training data of whoever is signed in, all of what they chose or none of it. Their devices
 * drop their copies when they next reach the server, and can't send any of it again.
 */
export function clearTrainingData(
	db: Db,
	cookies: Cookies,
	whatToClear: WhatToClear
): { cleared: true } | { notSignedIn: true } {
	return db.transaction(
		() => {
			const user = signedInUser(db, cookies);
			if (!user) return { notSignedIn: true };

			deleteAllHistory(db, user.id);
			if (whatToClear === 'allTrainingData') {
				replaceAllSetupsWithDefault(db, user.id);
				deleteAllEquipment(db, user.id);
				deleteAllCustomExercises(db, user.id);
			}
			return { cleared: true };
		},
		{ behavior: 'immediate' }
	);
}
