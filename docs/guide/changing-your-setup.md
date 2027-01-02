# Changing your setup

Your setup holds your training days and their order, the exercises with their sets and rep ranges, warm-ups, the rules for targets, the messages and the layout of the workout screen. It doesn't hold your equipment or history.

The **Setup** page shows it. It's in the navigation, and is marked there while a change is waiting. **Workouts** and **Settings** open from the links at its top.

You can [edit your workouts by hand](#edit-your-workouts), [save what you did in a workout](working-out.md#save-what-you-did-to-your-setup) and [choose the workout screen](#choose-the-workout-screen). Everything else, and any edit an AI app or a [file you import](#export-and-import) makes, arrives as a proposal, and nothing changes until you accept it.

Editing and the Setup page need a connection.

## Edit your workouts

In **Workouts**, press a card, then **Edit**. You can:

- Rename the workout
- **Add exercise**, from the built-in ones and your own
- Move an exercise up or down, or remove it
- Set each exercise's sets, fewest and most reps, and **Go to failure**
- Give an exercise a [note, rest times or a superset](#notes-rest-times-and-supersets)

Press **Save** to use the changes from your next workout. Until then nothing changes, and leaving the editor asks first. A workout needs a name and at least one exercise.

An exercise you add starts with the sets, rep range, failure setting and rules for adding weight that your setup uses most, and no warm-up, note, rest time or superset. The rules for adding weight, warm-ups, messages and the workout screen's layout can't be edited by hand. Ask an AI app you've connected to change those.

### Notes, rest times and supersets

Press **Note, rest and superset** on an exercise. A workout's preview shows what you've set.

**Note** is for things to remember each time, such as a seat height. To remove it, clear it. Notes are in the file when you [export your setup](#export-and-import).

**Rest in seconds** is how long to rest after each set. Type whole seconds, such as 90, and the editor also shows it as 1:30. 0 means no rest. For times that differ, tick **A different rest time for each set**, then fill in all of them or none. If you add sets, each new one starts with the last set's time.

An empty rest time saves nothing for the exercise, so the length of your setup's rest timer applies. The editor shows that length, or says that your setup has no rest timer.

A superset is two or more neighbouring exercises done in turn: one set of each, then round again. A bar and the word **Superset** show which belong together.

- **Superset with next** groups an exercise with the one below it. If either is already in a superset, everything in both becomes one superset
- **Take out of superset** leaves the others together. An exercise from the middle moves to just after them
- Moving within a superset only changes the order
- Moving the first exercise up, or the last one down, takes it out of the superset. It stays where it is until you move it again
- Moving past a superset goes past all of it. Moving never adds an exercise to a superset

A superset left with one exercise is no longer a superset.

During a workout, notes, rest times and supersets apply only on the screen with [the whole workout on one page](working-out.md#the-whole-workout-on-one-page).

Also in **Workouts**:

- **Add workout** opens the same editor. The new workout comes last in the order
- **Change order** sets the order the workouts come round in. Move them, then press **Save**
- **Remove workout**, in a workout's preview, asks first and then removes it straight away. Past workouts stay in History. The last workout can't be removed

A save or removal, including a save from a finished workout, puts any change that's waiting for you out of date, so you can only reject it. A workout in progress keeps the version it started with. If your setup changed elsewhere while you were editing, nothing is saved, and what you typed stays on screen.

To undo a save or removal, press **Undo** in the message at the foot of the screen, or [restore the earlier version](#undo-a-change) later.

## Choose the workout screen

Under **Workout screen** in **Workouts**, press the button to switch between one set at a time and [the whole workout on one page](working-out.md#the-whole-workout-on-one-page). The switch is an edit of your setup, so it needs a connection. It's saved straight away, puts any change that's waiting for you out of date, and can be undone like any other edit. A workout in progress keeps the screen it started with.

## Read a proposed change

It's at the top of the Setup page, under the date it was proposed. If the only change is one exercise's rep range or number of sets, the heading says it, such as "4 to 6 reps on Barbell Bench Press", with the **Now** and **After** values below. Otherwise the heading counts the changes, such as "3 changes to your setup", and each one is listed.

Under **What you'd notice**, depending on the change, you see:

- **What it would have done**: how targets would have differed over your last 10 workouts
- **Workout screen**: pictures of the current and proposed layouts, with example numbers
- **Custom exercises it would add**

On a computer, **In your setup file** also shows the lines of your setup that would change. Lines starting with `-` are removed, and lines starting with `+` are added.

## Accept it or keep your setup

Press **Accept change** to use the new setup from your next workout. A workout in progress keeps the old one.

Press **Keep as is** to leave your setup as it is. The proposed change is rejected, and can't be brought back.

If your setup changed after the change was proposed, it can't be accepted, and you can only press **Keep as is**. An Ironaut update that changes the setup format does the same.

## Undo a change

Right after accepting, saving or removing, press **Undo** in the message at the foot of the screen. It goes after a few seconds.

Later, find the setup you want under **Earlier versions** and press **Restore**. The one you had before joins the list, so you can switch back. Custom exercises that a change added stay.

Restoring or undoing doesn't touch your history.

## Export and import

Press **Export setup** to download `ironaut-setup.json`. It has your setup and the custom exercises it uses. It leaves out your history, weights and equipment. Names, messages and exercise notes in your setup are in it. Notes can be personal, such as one about an injury, so read them all before you share the file.

To use a file from this or another Ironaut server:

1. Under **Import a setup**, choose the file
2. Press **Import setup**
3. Read the proposed change, then press **Accept change** or **Keep as is**

The file can be up to 1 MB. Custom exercises in it are only added if you accept. If Ironaut can't use the file, it says why and saves nothing.
