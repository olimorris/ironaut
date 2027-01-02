// Start in the navigation. It works from what's on the device, so it's the same on every page, with or
// without a connection.

import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { navigating } from '$app/state';
import { pagesThatAskBeforeLeaving } from '#lib/ui/navigation.ts';
import {
	accountToShowOffline,
	onWorkoutStorageChange,
	WorkoutStorage
} from '#lib/workout/storage.ts';
import { openToday, savedTodayData, tryToStartWorkout } from '#lib/workout/today.ts';
import { onDeviceChange } from './changes.ts';

/** The context key for the layout's `StartFromNavigation`. */
export const START_FROM_NAVIGATION = Symbol('start from the navigation');

/** Goes up each time Start makes a new workout, so that an open workout page moves on to it. */
export const workoutsStarted = $state({ count: 0 });

/** What Start would open. */
export interface StartTarget {
	workoutName: string;
	isInProgress: boolean;
}

export class StartFromNavigation {
	/** Undefined until something has been downloaded to the device. Start then just opens Today. */
	target = $state.raw<StartTarget>();
	/** Why the device couldn't save the new workout. */
	problem = $state<string | null>(null);

	/** Set while the open page is being asked whether it can be left. */
	#isAskingToLeave = false;

	/** Keeps `target` up to date. Returns what stops that. */
	watch() {
		const stops = [
			onWorkoutStorageChange(this.refresh),
			// Ending a workout tells nobody in this tab until it's saved.
			onDeviceChange(this.refresh)
		];
		this.refresh();
		return () => stops.forEach((stop) => stop());
	}

	/**
	 * Waits for the code that changed the device to finish. A last set is saved just before its workout
	 * is ended, and `openToday` would end it in between, without its offer.
	 */
	refresh = () => {
		queueMicrotask(() => {
			const view = this.#readDevice()?.view;
			if (!view) this.target = undefined;
			else if (view.dayInProgress === null) {
				this.target = { workoutName: view.nextDay.name, isInProgress: false };
			} else this.target = { workoutName: view.dayInProgress, isInProgress: true };
		});
	};

	/** For a click on Start. `current` is the route of the open page. */
	async press(event: MouseEvent, current: string | null) {
		// Without a name it's an ordinary link to Today. A new tab or window is the browser's to open.
		const opensElsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
		if (!this.target || opensElsewhere) return;
		event.preventDefault();
		this.problem = null;

		// The workout page shows a new workout by itself, and going to it again would load it again.
		if (current === '/workout') {
			this.#openOrStartWorkout();
			return;
		}
		// A navigation that's under way has already asked.
		const mayAsk = pagesThatAskBeforeLeaving.some((route) => route === current) && !navigating.to;
		if (mayAsk) {
			this.#isAskingToLeave = true;
			await goto(resolve('/workout'));
			this.#isAskingToLeave = false;
			return;
		}
		const storage = this.#openOrStartWorkout();
		if (!storage) return;
		// Without a connection the next page loads in full, which loses what's only in memory.
		await storage.savedOrWaitingForServer();
		await goto(resolve('/workout'));
	}

	/** Call from `beforeNavigate`, to start the workout only if the person chooses to leave. */
	beforeNavigate() {
		if (!this.#isAskingToLeave) return;
		this.#isAskingToLeave = false;
		// By then every page has had its say, and `navigating` is set unless one of them said no.
		queueMicrotask(() => {
			if (navigating.to) this.#openOrStartWorkout();
		});
	}

	/** Returns the device's storage if there's now a workout to open. */
	#openOrStartWorkout(): WorkoutStorage | undefined {
		const device = this.#readDevice();
		if (!device) return undefined;
		const { storage, view } = device;
		if (view.dayInProgress !== null) return storage;

		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- it's only read once
		const now = new Date();
		this.problem = tryToStartWorkout(storage, view.setupForNewWorkouts, view.nextDay.key, now);
		if (this.problem !== null) return undefined;
		workoutsStarted.count++;
		this.refresh();
		return storage;
	}

	#readDevice() {
		const account = accountToShowOffline();
		if (account === null) return undefined;
		const storage = new WorkoutStorage(account);
		const data = savedTodayData(storage);
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- it's only read once
		const now = new Date();
		return data && { storage, view: openToday(storage, data, now) };
	}
}
