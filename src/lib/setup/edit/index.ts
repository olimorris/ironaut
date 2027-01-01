// Changes that a person makes to a setup by hand. Each takes a setup and returns a changed copy.
// They run in the browser and on the server. The setup has to be a plain object, because
// `structuredClone` can't copy a Svelte `$state` proxy.
//
// A day in `programme.days` is what people see as a workout. Nothing here checks that the result is
// valid, so a workout can be empty while it's being edited. `validateSetup` refuses it on saving.
// Supersets do stay valid: an exercise that an edit separates from its superset loses its label.

export {
	addExercise,
	arrangeExercises,
	changeExercise,
	moveExercise,
	removeExercise
} from './exercises';
export { addWorkout, moveInRotation, removeWorkout, renameWorkout } from './workouts';
