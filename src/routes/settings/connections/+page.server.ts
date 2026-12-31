import { fail } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { listKeys, revokeOwnKey } from '#lib/server/keys/keys.ts';
import { appAddresses } from '#lib/server/oauth/address.ts';
import { endOwnConnection, listConnections } from '#lib/server/oauth/connections.ts';
import { accessLevelLabel } from '#lib/server/oauth/scopes.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({
	connections: listConnections(getDb(), locals.user!.id).map((connection) => ({
		id: connection.id,
		appName: connection.appName,
		accessLevel: accessLevelLabel(connection.scope),
		createdAt: connection.createdAt,
		lastUsedAt: connection.lastUsedAt
	})),
	keys: listKeys(getDb(), locals.user!.id).map(({ scope, ...key }) => ({
		...key,
		accessLevel: accessLevelLabel(scope)
	})),
	/** What to enter in Claude. Undefined while connecting apps is off. */
	mcpAddress: appAddresses()?.mcp,
	/** What "10 minutes ago" is counted from, as the device's clock may be wrong. */
	now: new Date()
});

export const actions: Actions = {
	async disconnect({ locals, request }) {
		const id = String((await request.formData()).get('id'));
		if (!endOwnConnection(getDb(), locals.user!.id, id)) return fail(404);
	},

	async revokeKey({ locals, request }) {
		const id = String((await request.formData()).get('id'));
		if (!revokeOwnKey(getDb(), locals.user!.id, id)) return fail(404);
	}
};
