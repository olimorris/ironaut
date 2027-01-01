import { beforeNavigate } from '$app/navigation';

/** Call while a component is made. Leaving the page then asks first, if there's something to lose. */
export function askBeforeLeaving(hasUnsavedChanges: () => boolean) {
	beforeNavigate(({ type, willUnload, cancel }) => {
		if (!hasUnsavedChanges()) return;
		// Closing or reloading the page: cancelling makes the browser ask in its own words.
		if (type === 'leave') cancel();
		// A full page load comes back here as `leave`, so asking now would ask twice.
		else if (!willUnload && !confirm('Leave without saving? Your changes will be lost.')) cancel();
	});
}
