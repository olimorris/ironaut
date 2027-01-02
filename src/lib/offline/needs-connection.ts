/** What to say about a page that can't be opened without a connection. */

interface OfflineMessage {
	title: string;
	message: string;
}

/** By the start of the address, with longer ones first. */
const MESSAGES: [pathStart: string, title: string, message: string][] = [
	['/workouts/edit', 'Edit workouts', 'Editing your workouts needs a connection.'],
	['/workouts/offer', 'Save to your setup', 'Saving to your setup needs a connection.'],
	[
		'/workouts',
		'Workouts',
		'Ironaut needs a connection once before it can show your workouts on this device.'
	],
	[
		'/workout',
		'Workout',
		'Ironaut needs a connection once before you can do a workout on this device.'
	],
	['/history/', 'Workout history', 'Seeing and correcting a past workout needs a connection.'],
	['/history', 'History', 'Seeing your past workouts needs a connection.'],
	['/exercises', 'Exercises', 'Seeing and adding exercises needs a connection.'],
	['/setups', 'Setup', 'Seeing and changing your setup needs a connection.'],
	['/settings/equipment', 'Equipment', 'Seeing and changing your equipment needs a connection.'],
	['/settings/import', 'Import from Strong', 'Importing workouts needs a connection.'],
	['/settings/people', 'People', 'Inviting and removing people needs a connection.'],
	['/settings/password', 'Change password', 'Changing your password needs a connection.'],
	['/settings/two-factor', 'Two-factor sign-in', 'Two-factor sign-in needs a connection.'],
	['/settings/connections', 'Connections', 'Connecting and disconnecting apps needs a connection.'],
	['/settings/clear-data', 'Clear data', 'Clearing data needs a connection.'],
	['/settings', 'Settings', 'Settings needs a connection. So does signing out.'],
	['/sign-in', 'Sign in', 'Signing in needs a connection.'],
	['/invite', 'Invite', 'Joining from an invite needs a connection.'],
	['/setup', 'Set up Ironaut', 'Setting up Ironaut needs a connection.'],
	['/oauth/authorize', 'Connect an app', 'Connecting an app needs a connection.']
];

export function offlineMessage(path: string): OfflineMessage {
	const found = MESSAGES.find(([pathStart]) => path.startsWith(pathStart));
	if (!found) return { title: 'Offline', message: `The page at ${path} needs a connection.` };
	const [, title, message] = found;
	return { title, message };
}
