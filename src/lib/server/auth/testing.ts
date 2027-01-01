import type { Cookies, RequestEvent } from '@sveltejs/kit';
import { isRedirect } from '@sveltejs/kit';
import { getTableName, is } from 'drizzle-orm';
import { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { Db } from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { createAccount, type User } from './accounts.ts';
import { finishSignIn } from './sign-in.ts';

/** Set-up shared by the auth tests. */

export const PASSWORD = 'correct horse battery';

export async function addAccount(db: Db, username = 'Ann', role: User['role'] = 'member') {
	const account = { username, email: `${username}@example.com`, password: PASSWORD } as const;
	const result = await createAccount(db, { ...account, role }, () => true);
	if (!('user' in result)) throw new Error('The test account was refused');
	return result.user;
}

/** A browser: it keeps cookies between requests. */
export class Device {
	jar = new Map<string, string>();
	/** What the last cookie of each name was set with. */
	attributes = new Map<string, object>();

	constructor(public address = '192.0.2.1') {}

	/** Another browser holding the same cookies. */
	copy() {
		const copy = new Device(this.address);
		copy.jar = new Map(this.jar);
		return copy;
	}

	cookies = {
		get: (name: string) => this.jar.get(name),
		set: (name: string, value: string, attributes: object) => {
			this.jar.set(name, value);
			this.attributes.set(name, attributes);
		},
		delete: (name: string) => this.jar.delete(name)
	} as unknown as Cookies;

	/** A request from this browser. With `form` it's a form post. */
	event(path: string, form?: Record<string, string>) {
		const url = new URL(path, 'http://localhost');
		const body = form && new URLSearchParams(form);
		// A browser always says which site a form was sent from.
		const headers = form && { origin: url.origin };
		return {
			url,
			request: new Request(url, { method: form ? 'POST' : 'GET', headers, body }),
			cookies: this.cookies,
			locals: { user: null },
			getClientAddress: () => this.address,
			isDataRequest: false,
			isRemoteRequest: false
		} as unknown as RequestEvent;
	}
}

/** Where a page or action sends the person, or undefined if it doesn't. */
export async function redirectOf(run: () => unknown): Promise<string | undefined> {
	try {
		await run();
	} catch (error) {
		if (isRedirect(error)) return String(error.location);
		throw error;
	}
}

/** A new browser that's signed in to the account. */
export function signedInDevice(db: Db, user: User) {
	const device = new Device();
	finishSignIn(db, device.cookies, user);
	return device;
}

const tables = Object.values(schema).filter((value) => is(value, SQLiteTable));

/** Every row in the database, under the name of its table, to show what a change left alone. */
export const everyRow = (db: Db): Record<string, unknown[]> =>
	Object.fromEntries(tables.map((table) => [getTableName(table), db.select().from(table).all()]));
