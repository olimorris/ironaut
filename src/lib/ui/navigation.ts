import type { PageRouteId } from '$app/types';
import type { IconName } from './Icon.svelte';

export interface NavLink {
	href: PageRouteId;
	label: string;
	icon: IconName;
	/** Set on Start, which starts or continues a workout and doesn't just open a page. */
	isStart?: true;
}

/** Every navigation link, in the order that the bottom bar, side strip and sidebar all show them. */
export const navLinks: NavLink[] = [
	{ href: '/', label: 'Today', icon: 'today' },
	{ href: '/history', label: 'History', icon: 'clock' },
	{ href: '/workout', label: 'Start', icon: 'barbell', isStart: true },
	{ href: '/exercises', label: 'Exercises', icon: 'lines' },
	{ href: '/setups', label: 'Setup', icon: 'sliders' }
];

/**
 * Whether a link is marked as the current page. History also is while a past workout is open.
 * `current` is the route of the open page, which is null if it couldn't be loaded, and `path` then
 * says which page it is.
 */
export function isCurrentLink(href: PageRouteId, current: string | null, path: () => string) {
	if (href === current) return true;
	if (href !== '/history') return false;
	return current === null ? /^\/history\/[^/]+$/.test(path()) : current === '/history/[session]';
}

/**
 * Pages that can ask before they're left, because something on them isn't saved. Start waits for the
 * answer on these before it starts a workout. A page that uses `askBeforeLeaving` belongs here.
 */
export const pagesThatAskBeforeLeaving: PageRouteId[] = ['/workouts/edit'];

/** Pages with no navigation in any layout. To hide it on a page, add the page's route ID here. */
export const pagesWithoutNavigation: PageRouteId[] = [
	'/(auth)/setup',
	'/(auth)/sign-in',
	'/(auth)/invite',
	'/oauth/authorize'
];

export const hasNavigation = (routeId: string | null) =>
	!pagesWithoutNavigation.some((id) => id === routeId);
