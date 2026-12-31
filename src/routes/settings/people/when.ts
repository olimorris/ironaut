const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayAndMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });

/** Such as "3 December", with the year when it isn't this one. */
export function dateOf(moment: Date, now: Date): string {
	const date = dayAndMonth.format(moment);
	const year = moment.getFullYear();
	return year === now.getFullYear() ? date : `${date} ${year}`;
}

/** Such as "today at 18:20", "yesterday at 18:20" or "3 December at 18:20". */
export function timeOf(moment: Date, now: Date): string {
	return `${dayOf(moment, now)} at ${time.format(moment)}`;
}

function dayOf(moment: Date, now: Date): string {
	const yesterday = new Date(now);
	yesterday.setDate(now.getDate() - 1);

	if (moment.toDateString() === now.toDateString()) return 'today';
	if (moment.toDateString() === yesterday.toDateString()) return 'yesterday';
	return dateOf(moment, now);
}
