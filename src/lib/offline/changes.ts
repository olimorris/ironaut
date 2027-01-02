/** Tells every open page, and the service worker, that something kept in IndexedDB has changed. */

const CHANNEL_NAME = 'ironaut-device-data';

/** `changedBy` is the page that made the change, which already knows. Leave it out to tell them all. */
export function announceDeviceChange(changedBy?: string) {
	const channel = new BroadcastChannel(CHANNEL_NAME);
	channel.postMessage({ changedBy });
	channel.close();
}

/** Listens for as long as the page is open, unless what it returns is called. */
export function onDeviceChange(listener: (changedBy: string | undefined) => void) {
	const channel = new BroadcastChannel(CHANNEL_NAME);
	channel.onmessage = ({ data }) => listener(data.changedBy);
	return () => channel.close();
}
