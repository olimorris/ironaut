import { createHash } from 'node:crypto';

/**
 * The same UUID for the same text. History's IDs are made with it by whatever has to recognise a
 * workout it has added before (docs/adr/0032), so how it makes them never changes.
 *
 * Devices recognise these IDs by their version, 8 (`canBeAddedAgain` in `src/lib/offline/cleared.ts`).
 */
export function uuidFrom(text: string): string {
	const hex = createHash('sha256').update(text).digest('hex');
	// Version 8 is for UUIDs made in a way of one's own. The `8` before the fourth part is the variant.
	return [
		hex.slice(0, 8),
		hex.slice(8, 12),
		`8${hex.slice(12, 15)}`,
		`8${hex.slice(15, 18)}`,
		hex.slice(18, 30)
	].join('-');
}
