import type { PageRouteId } from '$app/types';
import type { IconName } from './Icon.svelte';

export interface NavLink {
	href: PageRouteId;
	label: string;
	icon: IconName;
}

/**
 * Every navigation link, in the order that the bottom bar, side strip and sidebar all show them.
 * Only pages that exist are listed. Add the rest in their place in the full order: Today, Workouts,
 * History, Exercises, Settings.
 */
export const navLinks: NavLink[] = [
	{ href: '/', label: 'Today', icon: 'today' },
	{ href: '/workouts', label: 'Workouts', icon: 'workouts' },
	{ href: '/history', label: 'History', icon: 'check' },
	{ href: '/exercises', label: 'Exercises', icon: 'search' },
	{ href: '/settings', label: 'Settings', icon: 'settings' }
];

/** Pages with no navigation in any layout. To hide it on a page, add the page's route ID here. */
export const pagesWithoutNavigation: PageRouteId[] = [
	'/(auth)/setup',
	'/(auth)/sign-in',
	'/(auth)/invite',
	'/oauth/authorize'
];

export const hasNavigation = (routeId: string | null) =>
	!pagesWithoutNavigation.some((id) => id === routeId);
