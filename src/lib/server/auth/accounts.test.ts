import { beforeEach, expect, test } from 'vitest';
import type { Db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { createTestDb } from '../db/testing.ts';
import { createAccount, findUser, type NewAccount } from './accounts.ts';
import { addAccount, PASSWORD } from './testing.ts';

let db: Db;

beforeEach(async () => {
	db = createTestDb();
	await addAccount(db, 'Zoë');
});

const create = (changes: Partial<NewAccount>, claim = () => true) =>
	createAccount(
		db,
		{ username: 'Ann', email: '', password: PASSWORD, role: 'member', ...changes },
		claim
	);

const usernames = () =>
	db
		.select()
		.from(users)
		.all()
		.map(({ username }) => username);

test.each<[string, Partial<NewAccount>, object]>([
	['an empty username', { username: '  ' }, { username: 'Enter a username.' }],
	['an @ in it', { username: 'ann@home' }, { username: "A username can't contain @." }],
	['51 characters', { username: 'x'.repeat(51) }, { username: 'Use at most 50 characters.' }],
	[
		'a control character',
		{ username: 'an\u0007n' },
		{ username: 'Use only letters, numbers and symbols.' }
	],
	[
		"someone else's username in other capitals",
		{ username: ' ZOË ' },
		{ username: 'That username is taken.' }
	],
	["someone else's email", { email: 'ZOË@example.com' }, { email: 'That email is taken.' }],
	[
		'an email without an @',
		{ email: 'ann' },
		{ email: 'Enter an email like ann@example.com, or leave it empty.' }
	],
	['a short password', { password: 'short' }, { password: 'Use at least 15 characters.' }]
])('an account with %s is refused', async (_, changes, problems) => {
	expect(await create(changes)).toEqual({ problems });

	expect(usernames()).toEqual(['Zoë']);
});

test('a refused claim creates nothing', async () => {
	expect(await create({}, () => false)).toEqual({ problems: {} });

	expect(usernames()).toEqual(['Zoë']);
});

test('several people can have no email', async () => {
	await create({});
	await create({ username: 'Ben' });

	expect(usernames()).toEqual(['Zoë', 'Ann', 'Ben']);
});

test('a username is kept as typed, and found in any capitals', async () => {
	await create({ username: ' aNN ' });

	expect(findUser(db, 'Ann')).toMatchObject({ username: 'aNN', usernameKey: 'ann' });
});
