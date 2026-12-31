const MINUTE = 60 * 1000;

const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const dateAndTime = new Intl.DateTimeFormat('en-GB', {
	day: 'numeric',
	month: 'short',
	year: 'numeric',
	hour: '2-digit',
	minute: '2-digit'
});

/** Such as "26 Dec 2026, 14:05". */
export const exactly = (moment: Date) => dateAndTime.format(moment);

/** Such as "10 minutes ago", "today at 07:12" or "yesterday at 21:14", and older ones in full. */
export function recently(moment: Date, now: Date): string {
	const minutes = Math.floor((now.getTime() - moment.getTime()) / MINUTE);
	if (minutes < 1) return 'just now';
	if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;

	const yesterday = new Date(now);
	yesterday.setDate(now.getDate() - 1);
	if (isSameDay(moment, now)) return `today at ${time.format(moment)}`;
	if (isSameDay(moment, yesterday)) return `yesterday at ${time.format(moment)}`;
	return exactly(moment);
}

const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
