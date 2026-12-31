import { json } from '@sveltejs/kit';
import { readNewEquipment } from '#lib/equipment/index.ts';
import { getDb } from '#lib/server/db/index.ts';
import { addEquipment, listEquipment } from '#lib/server/equipment/index.ts';
import { badInput, readJson, signInFirst } from '#lib/server/equipment/requests.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	if (!locals.user) return signInFirst();
	return json({ equipment: listEquipment(getDb(), locals.user.id) });
};

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) return signInFirst();
	const body = await readJson(request);
	if ('refusal' in body) return body.refusal;
	const input = readNewEquipment(body.value);
	if ('problem' in input) return badInput(input.problem);

	return json(addEquipment(getDb(), locals.user.id, input.value), { status: 201 });
};
