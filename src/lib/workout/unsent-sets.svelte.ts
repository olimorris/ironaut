/** How many places in the open page already say how many sets are waiting, so that it's said once. */
export const unsentSetsOnScreen = $state({ count: 0 });

/** What to say about sets that are only on this device. Null when there are none. */
export function unsentSetsText(count: number): string | null {
	if (count === 0) return null;
	return count === 1
		? "1 set not sent yet. It's saved on this device."
		: `${count} sets not sent yet. They're saved on this device.`;
}
