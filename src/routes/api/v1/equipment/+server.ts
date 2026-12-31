import { json } from '@sveltejs/kit';
import { readNewEquipment } from '#lib/equipment/index.ts';
import { getDb } from '#lib/server/db/index.ts';
import { addEquipment, listEquipment } from '#lib/server/equipment/index.ts';
import { badInput, readJson, signedInUserId } from '#lib/server/equipment/requests.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = (event) =>
	json({ equipment: listEquipment(getDb(), signedInUserId(event)) });

export const POST: RequestHandler = async (event) => {
	const userId = signedInUserId(event);
	const input = readNewEquipment(await readJson(event.request));
	if ('problem' in input) return badInput(input.problem);

	return json(addEquipment(getDb(), userId, input.value), { status: 201 });
};
