import { json } from '@sveltejs/kit';
import { readEquipmentChange } from '#lib/equipment/index.ts';
import { getDb } from '#lib/server/db/index.ts';
import { changeEquipment, removeEquipment } from '#lib/server/equipment/index.ts';
import { badInput, errorReply, readJson, signInFirst } from '#lib/server/equipment/requests.ts';
import type { RequestHandler } from './$types';

// Someone else's equipment gets the same answer as equipment that doesn't exist.
const notFound = () => errorReply(404, 'No such equipment');

export const PATCH: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.user) return signInFirst();
	const body = await readJson(request);
	if ('refusal' in body) return body.refusal;
	const input = readEquipmentChange(body.value);
	if ('problem' in input) return badInput(input.problem);

	const changed = changeEquipment(getDb(), locals.user.id, params.id, input.value);
	if (!changed) return notFound();
	return json(changed);
};

export const DELETE: RequestHandler = ({ locals, params }) => {
	if (!locals.user) return signInFirst();
	const removed = removeEquipment(getDb(), locals.user.id, params.id);
	if (!removed) return notFound();
	return new Response(null, { status: 204 });
};
