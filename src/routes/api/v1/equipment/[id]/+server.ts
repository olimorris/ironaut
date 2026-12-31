import { error, json } from '@sveltejs/kit';
import { readEquipmentChange } from '#lib/equipment/index.ts';
import { getDb } from '#lib/server/db/index.ts';
import { changeEquipment, removeEquipment } from '#lib/server/equipment/index.ts';
import { badInput, readJson, signedInUserId } from '#lib/server/equipment/requests.ts';
import type { RequestHandler } from './$types';

// Someone else's equipment gets the same answer as equipment that doesn't exist.
const NOT_FOUND = 'No such equipment';

export const PATCH: RequestHandler = async (event) => {
	const userId = signedInUserId(event);
	const input = readEquipmentChange(await readJson(event.request));
	if ('problem' in input) return badInput(input.problem);

	const changed = changeEquipment(getDb(), userId, event.params.id, input.value);
	if (!changed) error(404, NOT_FOUND);
	return json(changed);
};

export const DELETE: RequestHandler = (event) => {
	const removed = removeEquipment(getDb(), signedInUserId(event), event.params.id);
	if (!removed) error(404, NOT_FOUND);
	return new Response(null, { status: 204 });
};
