---
date: 2027-01-02
topics: ["history", "offline"]
paths: ["src/lib/workout/*.ts", "src/lib/workout/WorkoutControls.svelte", "src/lib/workout/one-page/Panels.svelte", "src/routes/workout/**"]
amends: [31]
---

# Cancelling a workout removes each done set as undo does, and then ends it

## Context

A workout in progress could only be finished, which keeps its ticked sets. People also start one by mistake, or want to drop it. Its sets can be on the server, on their way there, stored with the reply lost, or only on the device, and there may be no connection. A page that's already open, and the downloaded copy, can still have sets that the server has removed.

## Decision

**What cancelling does**

- It removes every done set of the workout, warm-ups included, by the rules for undo (see 0031 and 0036). A set that was never sent is deleted from the device. For one the server may have, a removal waits in the queue and is sent as an edit. Then it ends the workout, without an offer to save it to the setup
- The sets are removed before the workout ends. Other tabs read the device after each change, and one that saw the workout ended with its sets still there would show the Finish screen. If the app closes between the two, what's left is a workout in progress with no sets, and never a finished one in History
- It's all or nothing when it's pressed. `cancelWorkout` in `storage.ts` writes every removal to localStorage before it queues any. If one doesn't fit, it puts back what was there, and the workout stays in progress with a message
- The removals, and the session with its removed sets, stay on the device until `forgetSentSession` removes them, as after undo

**What the person sees**

- It always asks first, even with no set done, and says how many sets will be deleted. It can't be undone
- The page goes to Today once the device has saved the change, with or without a connection. There's no Finish screen

**What this changes in 0031**

- Finishing was the only way to end a workout early, and it keeps every logged set. Cancelling is a second way, and keeps none
- Undo took back one set at a time. Cancelling does the same to all of them at once

T112 still holds, because cancelling is the person ending the workout. So does T142, because a workout with no set done has no Finish screen.

## Alternatives rejected

- **Deleting the session and its sets from the device**: a set the server has, or is being sent, would come back in History
- **An API that deletes a whole session**: it would need a new kind of entry in the queue and a rule for sets that arrive afterwards. Removing each set already covers a lost reply and a later send
- **Ending the workout first**: another tab would show the Finish screen, and an app closed part way would leave a finished workout
- **Removing the sets one by one until one fails**: a full device would leave a workout in progress that had lost some of its sets

## Consequences

- The server keeps the removed sets in its edit log, and a session with no sets if the session was sent. The app's screens ignore it, but the `read_history` tool can return it
- A cancelled workout that was never sent leaves a session with no sets on the device, as one finished with nothing logged does
- Another tab only knows that the workout ended. Without a connection it can say "Workout finished" until the person goes to Today
- Anything else that a workout in progress comes to keep outside its own entry has to be removed by `cancelWorkout` too
