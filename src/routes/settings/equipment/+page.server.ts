import { fail } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import {
	addEquipment,
	changeEquipment,
	listEquipment,
	removeEquipment
} from '#lib/server/equipment/index.ts';
import { weightUnit } from '#lib/server/weight/unit.ts';
import { WEIGHT_UNITS } from '#lib/weight.ts';
import type { Actions, PageServerLoad } from './$types';
import { readForm, type Kind } from './weight-fields.ts';

// `locals.user` is set on every page that isn't public. See `src/hooks.server.ts`.

export const load: PageServerLoad = ({ locals }) => ({
	unit: weightUnit(getDb(), locals.user!.id),
	equipment: listEquipment(getDb(), locals.user!.id)
});

const gone = () => fail(404, { problems: {}, message: 'That equipment has already been removed.' });

/** Reads the add or change form. The unit is the one the person saw while typing. */
function read(
	form: FormData,
	userId: number,
	type: string,
	saved?: Parameters<typeof readForm>[2]
) {
	const text = (name: string) => String(form.get(name) ?? '');
	const unit =
		WEIGHT_UNITS.find((unit) => unit === form.get('unit')) ?? weightUnit(getDb(), userId);
	const kind: Kind = text('kind') === 'list' ? 'list' : 'range';
	const fields = {
		name: text('name'),
		type,
		kind,
		lowest: text('lowest'),
		highest: text('highest'),
		step: text('step'),
		list: text('list')
	};
	return readForm(fields, unit, saved);
}

export const actions: Actions = {
	async add({ request, locals }) {
		const form = await request.formData();
		const userId = locals.user!.id;
		const result = read(form, userId, String(form.get('type') ?? ''));
		if (!result.value) return fail(400, { problems: result.problems });
		return { name: addEquipment(getDb(), userId, result.value).name };
	},

	async change({ request, locals }) {
		const form = await request.formData();
		const userId = locals.user!.id;
		const id = String(form.get('id'));
		const piece = listEquipment(getDb(), userId).find((piece) => piece.id === id);
		if (!piece) return gone();

		const result = read(form, userId, piece.type, piece.weights);
		if (!result.value) return fail(400, { problems: result.problems });
		const { name, weights } = result.value;
		changeEquipment(getDb(), userId, id, { name, weights });
		return { name };
	},

	async remove({ request, locals }) {
		const form = await request.formData();
		const removed = removeEquipment(getDb(), locals.user!.id, String(form.get('id')));
		if (!removed) return gone();
	}
};
