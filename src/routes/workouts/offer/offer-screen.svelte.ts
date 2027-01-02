// The page that offers to save a finished workout to the setup: what it shows and what its buttons do.
// `OfferScreen.svelte` only draws it. The device keeps the offer, and the server is asked for the rest.

import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { connection } from '#lib/offline/connection.svelte.ts';
import type { SetupToEdit } from '#lib/server/setups/index.ts';
import type { Day, SetupError } from '#lib/setup/index.ts';
import {
	addAsWorkout,
	describeChanges,
	isOutOfDate,
	isSame,
	newExercises,
	updateWorkout,
	type WorkoutOffer
} from '#lib/workout/offer.ts';
import { accountToShowOffline, workoutsSaved, WorkoutStorage } from '#lib/workout/storage.ts';
import { lastChange } from '../last-change.svelte.ts';
import { send } from '../send.ts';

type Server = { accountId: number; editing: SetupToEdit | { errors: SetupError[] } };

export class OfferScreen {
	readonly #id: string | null;
	#storage: WorkoutStorage | undefined;

	/** False until the device has been read, which the server can't do. */
	isRead = $state(false);
	/** Undefined once it's been answered. */
	offer = $state.raw<WorkoutOffer>();
	#server = $state.raw<Server>();
	/** Why it couldn't be saved, or the setup couldn't be read. */
	problem = $state<string | null>(null);
	nameProblem = $state<string | null>(null);
	isSaving = $state(false);

	/** Set if there's a connection, and the server has said what the setup is. */
	readonly #editing = $derived.by(() => {
		const editing = this.#server?.editing;
		return !connection.isOffline && editing && 'setup' in editing ? editing : undefined;
	});

	constructor(id: string | null) {
		this.#id = id;
	}

	/** True for a workout started empty, which is saved as a new one. */
	get isNew(): boolean {
		return this.offer !== undefined && this.offer.day === undefined;
	}

	get title(): string {
		if (!this.offer) return 'Nothing to save';
		return this.offer.day ? `Update ${this.offer.day.name}?` : 'Save as a new workout?';
	}

	/** What saving would do, a line each. */
	get lines(): string[] {
		const { offer } = this;
		if (!offer) return [];
		if (offer.day) return describeChanges(offer);
		return newExercises(offer).map(({ exercise, tickedSets }) => {
			const sets = tickedSets === 1 ? '1 set' : `${tickedSets} sets`;
			return `${offer.exerciseNames[exercise]}, ${sets}`;
		});
	}

	get name(): string {
		return this.offer?.typedName ?? '';
	}

	typeName(typedName: string) {
		this.nameProblem = null;
		if (this.offer) this.#keep({ ...this.offer, typedName });
	}

	get isOffline(): boolean {
		return connection.isOffline;
	}

	get isFormatUnreadable(): boolean {
		return this.#server !== undefined && 'errors' in this.#server.editing;
	}

	/** Why the workout can't be updated any more. Null if it can. */
	get whyOutOfDate(): string | null {
		const { offer } = this;
		const setup = this.#editing?.setup;
		if (!offer?.day || !setup || !isOutOfDate(offer, setup)) return null;
		const what = Object.hasOwn(setup.programme.days, offer.setupDay) ? 'changed' : 'removed';
		return `${offer.day.name} was ${what} after you started this workout, so it can't be updated.`;
	}

	get hasWaitingProposal(): boolean {
		return this.#editing?.hasWaitingProposal ?? false;
	}

	get canSave(): boolean {
		return this.#editing !== undefined && this.whyOutOfDate === null && !this.isSaving;
	}

	readDevice() {
		const account = accountToShowOffline();
		this.#storage = account === null ? undefined : new WorkoutStorage(account);
		this.offer = this.#storage?.readOffers().find(({ id }) => id === this.#id);
		this.isRead = true;
	}

	/** Reads the latest setup. It also finds a save whose reply never came. */
	async readServer() {
		this.problem = null;
		const result = await send<Server>('read', {});
		if ('problem' in result) {
			this.problem = "Ironaut couldn't read your setup. Check your connection and try again.";
			return;
		}
		// Someone else may have signed in, and the offer isn't theirs.
		if (result.reply.accountId !== this.#storage?.accountId) return;
		this.#server = result.reply;
		if (!this.offer?.sent || this.isSaving) return;
		// So that Save can't be pressed while this finds out.
		this.isSaving = true;
		try {
			await this.#finishIfSaved();
		} finally {
			this.isSaving = false;
		}
	}

	async save() {
		const editing = this.#editing;
		if (!this.offer || !editing || !this.canSave) return;
		const name = this.name.trim();
		if (this.isNew && name === '') {
			this.nameProblem = 'Give the workout a name.';
			return;
		}

		this.isSaving = true;
		this.problem = null;
		try {
			// An earlier try may have been stored, and another would add it twice.
			if (this.offer.sent && (await this.#finishIfSaved()) !== 'not saved') return;

			const { setup, revision, usedWorkoutKeys } = editing;
			const { setup: changed, workoutKey } = this.offer.day
				? updateWorkout(this.offer, setup)
				: addAsWorkout(this.offer, setup, name, usedWorkoutKeys);
			const day: Day = changed.programme.days[workoutKey];
			this.#keep({ ...this.offer, sent: { revision, workoutKey, day } });
			// So that it's known what was sent, even if the app closes before the reply.
			await workoutsSaved();

			const result = await send<{ undoRevision: number }>('save', {
				setup: JSON.stringify(changed),
				openedRevision: String(revision)
			});
			if (!('problem' in result)) {
				await this.#done(day.name, result.reply.undoRevision);
			} else if (result.isOutOfDate) {
				await this.readServer();
				this.problem =
					'Not saved, because your setup had changed. This is the latest, so check it and try again.';
			} else {
				this.problem = result.problem;
			}
		} finally {
			this.isSaving = false;
		}
	}

	/** Saying no. The workout stays in History. */
	async dismiss() {
		if (this.offer) this.#storage?.removeOffer(this.offer.id);
		await goto(resolve('/'));
	}

	async #finishIfSaved(): Promise<'saved' | 'not saved' | 'unknown'> {
		const sent = this.offer!.sent!;
		const result = await send<{ day: Day | null; latestRevision: number }>('find', {
			revision: String(sent.revision + 1),
			workoutKey: sent.workoutKey
		});
		if ('problem' in result) {
			this.problem =
				"Ironaut couldn't check whether this was already saved. Check your connection and try again.";
			return 'unknown';
		}
		const { day, latestRevision } = result.reply;
		if (!isSame(day, sent.day)) return 'not saved';
		// After a later change, restoring the version before would undo that too.
		const isLatest = latestRevision === sent.revision + 1;
		await this.#done(sent.day.name, isLatest ? sent.revision : undefined);
		return 'saved';
	}

	async #done(name: string, undoRevision: number | undefined) {
		// The offer itself may have gone meanwhile, such as if the person deleted their workouts.
		if (this.#id !== null) this.#storage?.removeOffer(this.#id);
		await goto(resolve('/workouts'), { replaceState: true, invalidateAll: true });
		lastChange.current = { text: `Saved ${name}`, undoRevision };
	}

	#keep(offer: WorkoutOffer) {
		this.offer = offer;
		this.#storage?.saveOffer(offer);
	}
}
