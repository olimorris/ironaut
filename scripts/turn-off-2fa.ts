// Turns 2FA off for someone who has lost their phone and their recovery codes. It deletes their key and
// recovery codes, so make sure it's really them asking. It leaves their password and devices alone.
//
//     DATABASE_PATH=<path> node scripts/turn-off-2fa.ts <email or username>
import { removeTwoFactor } from '../src/lib/server/two-factor/store.ts';
import { runOnAccount } from './account.ts';

await runOnAccount('turn-off-2fa.ts', () => (db, user) => {
	const wasOn = removeTwoFactor(db, user.id);
	console.log(
		wasOn
			? `2FA is off for ${user.username}. Signing in needs only the password.`
			: `2FA was already off for ${user.username}.`
	);
});
