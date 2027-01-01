// Sets a new password for an account whose owner has forgotten theirs. It asks for the password, or
// reads it from one line of input. It's never an argument, which other users of the machine could see.
//
//     DATABASE_PATH=<path> node scripts/reset-password.ts <email or username>
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { passwordProblem } from '../src/lib/server/auth/passwords.ts';
import { setPassword } from '../src/lib/server/auth/reset.ts';
import { runOnAccount } from './account.ts';

await runOnAccount('reset-password.ts', async (username) => {
	const password = await askForPassword(username);
	const problem = passwordProblem(password);
	if (problem) throw new Error(`${problem} The password hasn't changed.`);

	return async (db, user) => {
		await setPassword(db, user, password);
		console.log(`${user.username} has a new password, and is signed out on every device.`);
	};
});

/** Asks twice in a terminal, without showing what's typed. Otherwise reads one line of input. */
async function askForPassword(username: string): Promise<string> {
	const { isTTY } = process.stdin;
	const hidden = new Writable({ write: (_chunk, _encoding, done) => done() });
	const input = createInterface({ input: process.stdin, output: hidden, terminal: isTTY });
	const lines = input[Symbol.asyncIterator]();

	async function ask(question: string) {
		if (isTTY) process.stdout.write(question);
		const { value, done } = await lines.next();
		if (isTTY) process.stdout.write('\n');
		if (done) throw new Error("No password was given. The password hasn't changed.");
		return value;
	}

	try {
		const password = await ask(`New password for ${username} (at least 15 characters): `);
		if (isTTY && (await ask('The same password again: ')) !== password) {
			throw new Error("Those don't match. The password hasn't changed.");
		}
		return password;
	} finally {
		input.close();
	}
}
