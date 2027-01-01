# Changing your setup

Your setup holds your training days and their order, the exercises with their sets and rep ranges, warm-ups, the rules for targets, the messages and the layout of the workout screen. It doesn't hold your equipment or history.

The **Setup** page shows it. To open it, go to **Workouts** and press **Setup**. While a change is waiting, **Workouts** is marked in the navigation, and the **Setup** link says so.

You can [edit your workouts by hand](#edit-your-workouts). Everything else, and any edit an AI app or a [file you import](#export-and-import) makes, arrives as a proposal, and nothing changes until you accept it.

Editing and the Setup page need a connection.

## Edit your workouts

In **Workouts**, press a card, then **Edit**. You can:

- Rename the workout
- **Add exercise**, from the built-in ones and your own
- Move an exercise up or down, or remove it
- Set each exercise's sets, fewest and most reps, and **Go to failure**

Press **Save** to use the changes from your next workout. Until then nothing changes, and leaving the editor asks first. A workout needs a name and at least one exercise.

An exercise you add starts with the sets, rep range, failure setting and rules for adding weight that your setup uses most, and no warm-up. The rules for adding weight, warm-ups, messages and the workout screen's layout can't be edited by hand. Ask an AI app you've connected to change those.

Also in **Workouts**:

- **Add workout** opens the same editor. The new workout comes last in the order
- **Change order** sets the order the workouts come round in. Move them, then press **Save**
- **Remove workout**, in a workout's preview, asks first and then removes it straight away. Past workouts stay in History. The last workout can't be removed

A save or removal puts any change that's waiting for you out of date, so you can only reject it. A workout in progress keeps the version it started with. If your setup changed elsewhere while you were editing, nothing is saved, and what you typed stays on screen.

To undo a save or removal, press **Undo** in the message at the foot of the screen, or [restore the earlier version](#undo-a-change) later.

## Read a proposed change

It's at the top of the Setup page, under **Proposed change**, with a list of what would change. Depending on the change, you also see:

- **Custom exercises it would add**
- **What it would have done**: how targets would have differed over your last 10 workouts
- **Workout screen**: pictures of the current and proposed layouts, with example numbers

## Accept or reject it

Press **Accept** to use the new setup from your next workout. A workout in progress keeps the old one.

Press **Reject** to leave your setup as it is. A rejected change can't be brought back.

If your setup changed after the change was proposed, you can only reject it. An Ironaut update that changes the setup format does the same.

## Undo a change

Right after accepting, saving or removing, press **Undo** in the message at the foot of the screen. It goes after a few seconds.

Later, find the setup you want under **Earlier versions** and press **Restore**. The one you had before joins the list, so you can switch back. Custom exercises that a change added stay.

Restoring or undoing doesn't touch your history.

## Export and import

Press **Export setup** to download `ironaut-setup.json`. It has your setup and the custom exercises it uses. It leaves out your history, weights and equipment. Names, messages and exercise notes in your setup are in it. Notes can be personal, such as one about an injury, so read them all before you share the file.

To use a file from this or another Ironaut server:

1. Under **Import a setup**, choose the file
2. Press **Import setup**
3. Read the proposed change, then **Accept** or **Reject** it

The file can be up to 1 MB. Custom exercises in it are only added if you accept. If Ironaut can't use the file, it says why and saves nothing.
