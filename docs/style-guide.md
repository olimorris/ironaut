# Style guide

How Ironaut looks and reads. The app is moving to this design in steps, so some screens don't follow it yet.

## 1. The idea

Ironaut is a logbook that shows you the weight you're about to lift.

1. The load is the star: one big picture of the bar, dumbbell or stack. Everything around it stays quiet.
2. Numbers look cast in iron: weights, reps and titles use a wide, heavy face.
3. Flat and edge to edge: no cards, shadows or gradients. Rules and bands of background separate things.
4. One hand, mid-set: big targets, one tap to log, main actions at the bottom.
5. Related to Macronaut: same body font, coral action button, navigation layout and folding phone layout. Steel blue replaces green and violet.

## 2. Colour

Use tokens only, never raw hex. The tokens are in `src/app.css`, each named `--color-` followed by the name here, unless the table gives another.

| Name    | Token              | Light     | Dark      | For                                         |
| ------- | ------------------ | --------- | --------- | ------------------------------------------- |
| bg      |                    | #F0F3F8   | #0E131E   | bands between sections, web side navigation |
| card    |                    | #FFFFFF   | #192132   | main surface                                |
| text    |                    | #111A2B   | #F1F5FD   | text, trained days, dumbbells, stacks       |
| quiet   |                    | #4D5B73   | #A9B6CD   | secondary text                              |
| line    |                    | #D9E0EB   | #2D384E   | 1px rules                                   |
| field   |                    | #74829A   | #71809B   | outlines of controls                        |
| track   |                    | #E3E9F2   | #2B3549   | input backgrounds                           |
| main    |                    | #1D5BBF   | #8DB8FF   | links, selection, chart lines               |
| tint    |                    | #DFE9FB   | #23355A   | selected rows, suggestion banner            |
| hero    |                    | #CFDDF6   | #1E3260   | the one coloured area on a screen           |
| tile    |                    | #FFFFFFB8 | #FFFFFF1C | controls on hero                            |
| slab    |                    | #111A2B26 | #F1F5FD2E | chart gridlines, unused stack plates        |
| steel   |                    | #8C99AE   | #7C8AA3   | bar, collars, handles                       |
| add     | `--color-action`   | #FF7F50   | #FF8A6B   | main action, and the pin in a stack         |
| on-add  | `--color-onaction` | #2E0E04   | #2E0E04   | text on add                                 |
| done    |                    | #DDF3E7   | #173A2E   | completed set row                           |
| on-done | `--color-ondone`   | #0B7A4E   | #7FE0B2   | completed tick                              |
| note    |                    | #FFF1D6   | #3B3018   | removed line in a setup diff                |
| on-note | `--color-onnote`   | #5F4300   | #FFD98A   | pinned exercise notes                       |

Plates are the same in both themes.

| Plate   | Token                | Colour  | Number  | Number's token       |
| ------- | -------------------- | ------- | ------- | -------------------- |
| 25 kg   | `--color-plate-25`   | #C8352F | #FFFFFF | `--color-onplate-25` |
| 20 kg   | `--color-plate-20`   | #2A62C9 | #FFFFFF | `--color-onplate-20` |
| 15 kg   | `--color-plate-15`   | #E5B21A | #111A2B | `--color-onplate-15` |
| 10 kg   | `--color-plate-10`   | #2E8B57 | #FFFFFF | `--color-onplate-10` |
| 5 kg    | `--color-plate-5`    | #F4F6FA | #111A2B | `--color-onplate-5`  |
| 2.5 kg  | `--color-plate-2-5`  | #39435A | none    |                      |
| 1.25 kg | `--color-plate-1-25` | #B4BDCC | none    |                      |

Rules:

- Coral means the main action, one coral button per screen.
- Green only means a completed set, never "good".
- hero once per screen.
- Plate colours only on plates.
- Never rely on colour alone: done sets have a tick, plates from 5 kg have numbers.
- Text contrast at least 4.5:1. The one exception is the number on the 10 kg plate, which is 4.25:1. It needs at least 3:1, so draw it at 24px or more, or at least 18.66px bold.

## 3. Type

Archivo (variable, with the width axis, SIL OFL): screen titles, weights, reps, plate numbers. DM Sans (SIL OFL): everything else, including exercise names in lists. Ship both with the app. Archivo's look depends on `font-stretch`.

| Role                    | Family  | Size     | Weight | Width | Letter spacing |
| ----------------------- | ------- | -------- | ------ | ----- | -------------- |
| Day name, web           | Archivo | 84       | 850    | 125%  | -0.035em       |
| Day name, phone         | Archivo | 56       | 850    | 125%  | -0.03em        |
| Screen title            | Archivo | 32 to 38 | 850    | 125%  | -0.03em        |
| Stepper number          | Archivo | 40       | 800    | 116%  | -0.02em        |
| Current exercise        | Archivo | 27       | 800    | 116%  | -0.025em       |
| Target in a list        | Archivo | 18 to 19 | 700    | 116%  | 0              |
| Number in the set table | Archivo | 18       | 700    | 105%  | 0              |
| Section heading         | DM Sans | 17 to 19 | 700    |       |                |
| Body                    | DM Sans | 15 to 16 | 400    |       |                |
| Secondary               | DM Sans | 13 to 14 | 400    |       |                |
| Navigation label        | DM Sans | 12       | 600    |       |                |

Tabular figures everywhere. Body line height 1.35, titles 1 to 1.15. Nothing under 12px. Sentence case, never all caps.

## 4. Space and shape

Phone side margin 20px, web content 36px. Sections on phones run full width with an 8px band of bg between them. Rows are split by a 1px line. No shadows.

Shapes:

- Square edges for page sections, set rows and hero on phones.
- 8px for weight and rep fields.
- 12 to 16px for ticks, steppers, segmented controls and web panels.
- Fully round for main buttons, rest timer, Duo and web actions.

Touch targets at least 44 x 44px. The main button is 56 to 60px tall.

## 5. Components

### Load picture

It changes with the equipment and its current weight.

- Barbell: bar running off the screen edge, collar, then plates heaviest to lightest. Caption "25 + 15 each side".
- Dumbbell: one dumbbell with its weight on both heads. "26 kg in each hand".
- Cable or stack: 20 plates, filled down to the weight, with a coral pin. "Pin at 75 kg".
- Bodyweight: no picture. "Bodyweight".

Plates per side are (weight - bar) / 2, largest first, from the person's own plates and bar weight (the designs assume a 20 kg bar). If the plates can't make the weight, say so. Never draw the wrong load. The drawn stack is 5 kg steps to 100 kg: use the real machine's steps. The picture is decorative and the caption carries it for screen readers. A new plate slides on over 220ms, nothing moves with reduced motion. In the exercise list, barbell lifts get a small version without numbers, other equipment none.

### Set table

Columns Set, Last, kg, Reps, Done, in that order.

- To do: fields on track, outlined tick. Current: also a 2px main outline on both fields. Done: the whole row turns done, edge to edge, fields lose their background, tick solid on-done.
- kg and Reps start at the target. Last shows the previous result.
- Labels: W warm-up, F to failure, a number for a normal working set. Warm-ups don't use up numbers. Each letter has a full label for screen readers.
- On phones, tapping a number opens the stepper panel. On the web, people type into the field. Tapping a tick again undoes it.
- Above the table: exercise name, the reason for the target, then the pinned note with a pin icon in on-note.

### Stepper

Minus, number, plus, in a tile or track strip. Weight moves by the equipment's real step, reps by 1.

### Rest timer

Starts by itself after a working set, not a warm-up. Shows the countdown, -15 and +15, and a tap skips it.

### Finish

Outlined while sets are left, coral when every set is done.

### Navigation

- Phone: bottom bar Today, History, Start, Exercises, Setup, with Start a raised coral circle.
- Folding phone: the same five as icons in an 84px strip on the right, its top 182px clear for the clock and camera.
- Web: 212px side navigation with a coral Start button that names the workout.

During a workout, the rest timer and Finish replace navigation. Workouts and Settings open from Setup.

### Progress chart

One exercise, one line, in main, 2px, 12px points ringed in hero. Tapping or hovering a point updates the reading above, and every point is a button with a full label. The strip below shows how long was spent at each weight. The list of sessions underneath is the text version. Measure is a user option, estimated 1RM (Brzycki, weight \* 36 / (37 - reps)) or weight, named on screen. Never two scales on one chart.

### Calendar

Trained days are solid text circles with the workout name underneath. Rest days are plain. No streaks or missed days.

### Change review

The heading states the change in full: "Claude suggests 4 to 6 reps on Bench Press". Then a picture of before and after, why, what the user would notice, and "Keep as is" and "Accept change". The web also shows the lines that change in the setup file.

## 6. Words

Plain, short, specific: "Aim for 5 reps. You got 4 last time." Use `100 × 5` for 100 kg for 5 reps. Buttons say what happens: "Save workout", "Accept change". Describe results, don't cheer: "Same as last time". Call the agent by its own name, only when it made the suggestion. No streaks, badges or emoji.

## 7. Sizes

- Phone: 390 x 844, 47px clear at the top, 34px at the bottom.
- Folding phone closed: 466 x 678, which is 382px of content and the 84px strip.
- Folding phone open: 951 x 669, with the current set on the left, the full list in the middle and the strip on the right.
- Web: 1280 x 800. Columns stack below 1000px, side navigation moves to the top below 760px.

## 8. What users and agents can change

Setups use named colours and sizes, never CSS or HTML. Fixed in every setup: contrast and touch target minimums; a way to enter weight and reps and save a set; undo, swap exercise and Finish always reachable. The "Same app, 5x5 setup" design shows how far a setup can move from the default with mostly the same parts.

## 9. Not decided or not drawn

- Editing by hand already exists, in Workouts.
- The one-page workout screen is the default. One set at a time is a choice on the Workouts page.
- Chart measure: undecided.
- Not drawn: Setup, Workouts, Settings, sign-in, first run, empty states, errors, offline, creating and swapping an exercise, overflow menus; on the folding phone, History, Exercises, Finish, change review and everything upright. Restyle what exists with the rules above and keep its behaviour.

## 10. Logo

A kettlebell with a visor.

| Files                                                         | Use                                                                                      |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `src/lib/ui/logo/logo.svg`, `logo-dark.svg`                   | The mark alone, on light and dark backgrounds. `Wordmark.svelte` puts it beside the name |
| `static/apple-touch-icon.png`, `icon-192.png`, `icon-512.png` | Home screen icons                                                                        |
| `static/favicon.svg`                                          | The browser tab. A simpler mark, which switches between light and dark by itself         |

- Gradients belong to the logo only.
- On the web the mark sits beside the name at the top of the side navigation.
- Clear space of half the visor's width.
- Don't recolour or tilt it or put a face in it.
- Never use `alternative-planet/`.
