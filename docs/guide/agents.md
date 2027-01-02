# Use an AI agent

Connect your own AI agent and say how you want to train: "One hard set per exercise, three days a week". It writes a programme for you to check. Nothing about your setup changes until you accept it.

A workout itself uses no AI. The app runs the rules in your [setup](changing-your-setup.md), with or without a connection.

## Connect it

Pick your agent:

| Agent                                               | Guide                                                             | How it signs in                  |
| --------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------- |
| Claude on the web, on your desktop or on your phone | [Connect Claude](connect-claude.md)                               | A sign-in page                   |
| ChatGPT                                             | [Connect ChatGPT](connect-chatgpt.md)                             | A sign-in page                   |
| Gemini                                              | [Connect Gemini](connect-gemini.md)                               | A sign-in page                   |
| Claude Code and Codex                               | [Connect Claude Code and Codex](connect-claude-code-and-codex.md) | A key                            |
| Anything else that speaks MCP                       | [Connect another app](connect-another-app.md)                     | A client ID and secret, or a key |

Whatever your agent reads is sent to the company that runs its model. That can be your setup, your exercises and your workout history, with the names of the equipment you used.

## What you can allow

You pick one when you connect:

| Access level         | The agent can                                                                                                                            | It can't                        |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| **Read only**        | Read your setup, exercises and workout history, with the names of the equipment you used, and replay a proposed change over your history | Add, change or suggest anything |
| **Read and propose** | Everything above, plus suggest changes to your setup. It can also add exercises and log workouts, and **both take effect straight away** | Approve a change to your setup  |

No agent can approve a change to your setup, delete anything, change your equipment or touch your account. It also can't change or remove a workout or an exercise after adding it. To fix a workout it got wrong, [correct it in History](working-out.md#correct-history). To get rid of an exercise, [hide it](equipment.md#add-your-own-exercise).

To ask for a programme, you need **Read and propose**.

## Ask for a programme

### Before you start

Your agent can't look up your list of equipment or its weights, only the names of what you used in past workouts. Open **Settings**, then **Equipment**, and [check the weights](equipment.md) against what your gym has. Targets use them, whatever programme you pick.

### 1. Send the first message

Say what you want, how often you can train and what you have to train with:

> I want a Heavy Duty programme in Ironaut, like Mike Mentzer's: one hard set per exercise. I can train three days a week. I've got a full gym, but no hack squat machine.

If you only say "make me a programme", a good agent asks about your equipment and training days first. Answer in your own words. Also worth saying:

- Lifts you can't do or want to keep
- Injuries
- How long you've got for a workout
- That you count in pounds, if you do. Ironaut gives the agent every weight in kg

A programme never holds the weights you lift. Ironaut works those out from your history and the programme's rules, and asks you for a starting weight the first time you do each exercise.

### 2. Let it work

Your app may ask you to allow each tool. A good agent:

1. Reads the format (`get_schema`) and your current setup (`get_setup`)
2. May read what you've lifted (`read_history`)
3. Finds each exercise's ID (`search_exercises`)
4. Adds any exercise Ironaut doesn't have (`create_exercise`). This one takes effect straight away
5. Sends the whole new setup as one proposal (`propose_change`)
6. May check what it would have done to your recent targets (`preview_change`)

If the setup has a mistake, Ironaut names each field to fix, saves nothing, and the agent tries again.

The agent should then tell you what would change, and that you have to accept it yourself.

### 3. Read the proposal

In Ironaut, open **Setup**. The proposal is at the top, and you'll see:

- A heading and what would change, written by Ironaut and not by the agent. If the only change is one exercise's rep range or number of sets, the heading says it, with the **Now** and **After** values. Otherwise every change is listed
- Under **What you'd notice**:
  - **What it would have done**: how targets would have differed over your last 10 workouts. With no workouts yet, it says there's nothing to replay
  - **Workout screen**: pictures of the current and proposed layouts, if the layout changes
  - **Custom exercises it would add**, if the proposal came from an [imported file](changing-your-setup.md#export-and-import). Exercises your agent created are already in **Exercises**
- On a computer, **In your setup file**: the lines of your setup that would change

Read the changes against what you asked for: the days, the exercises, the sets and rep ranges, and the rules for targets.

### 4. Ask for changes, if you want any

Tell your agent what's wrong: "Swap the deadlift for a Romanian deadlift, and rest two days between workouts." It sends a new proposal. The old one stays on the Setup page until you press **Keep as is**.

### 5. Accept it

Press **Accept change**. Your next workout uses the new setup. A workout in progress keeps the old one.

If you accept one of several waiting proposals, the others can then only be rejected.

If you train without a connection, open Ironaut once while you're online, so the device gets the new setup.

### 6. Undo it, if you need to

Right after accepting, press **Undo** in the message at the foot of the screen. It goes after a few seconds.

Later, find your old setup under **Earlier versions** and press **Restore**. The one you had before joins the list, so you can switch back. Your history isn't touched, and exercises the agent added stay.

## Other things to ask

With either access level:

- "What did I do last week?"
- "How has my bench press changed?"
- "What does my setup do when I miss reps?"

With **Read and propose**:

- "Add a 15 second rest-pause timer to my workout screen"
- "Make the done button bigger"
- "Add warm-ups to my squat"
- "I did three sets of 8 push-ups and a 20 minute walk today, log the push-ups"

Check what it logs. It can get a weight, a rep count or an exercise wrong, and logged workouts take effect straight away.

## Change or end its access

A connection or key keeps the access level it was given. To change it, end it and connect again.

Open **Settings**, then **Connections**. There you can **Disconnect** an app, **Remove** an app you added or **Revoke** a key. It's refused from its next request. What it has already read stays with the company that runs it.

Changing or resetting your password disconnects every app, removes the apps you added and revokes every key. Signing out does none of that.

## For people building on Ironaut

The [reference](../reference/README.md) covers the setup format, workout screen, rules and API.
