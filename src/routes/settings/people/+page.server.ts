import { fail } from '@sveltejs/kit';
import { requireAdmin } from '#lib/server/auth/admin.ts';
import { listPeople } from '#lib/server/auth/people.ts';
import { getDb } from '#lib/server/db/index.ts';
import { cancelInvite, createInvite, INVITE_DAYS, openInvites } from '#lib/server/invites/index.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const admin = requireAdmin(locals);
	const db = getDb();
	return {
		adminId: admin.id,
		people: listPeople(db),
		invites: openInvites(db),
		inviteDays: INVITE_DAYS,
		/** What "today at 18:20" goes by, as the device's clock may be wrong. */
		now: new Date()
	};
};

export const actions: Actions = {
	invite({ locals, url }) {
		requireAdmin(locals);
		const { id, token, expiresAt } = createInvite(getDb());
		// The full link is only ever in this reply.
		return { made: { id, link: `${url.origin}/invite?token=${token}`, expiresAt } };
	},

	async cancel({ locals, request }) {
		requireAdmin(locals);
		const id = Number((await request.formData()).get('id'));
		if (!cancelInvite(getDb(), id)) return fail(409, { alreadyStopped: true });
	}
};
