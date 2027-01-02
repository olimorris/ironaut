---
date: 2027-01-02
topics: ["layout", "setup"]
paths: ["src/lib/workout/components/**", "src/lib/workout/active-workout.svelte.ts"]
amends: [11]
---

# The load picture belongs to the weight control, and setups don't list it

## Context

The screen that shows one set at a time draws a picture of the weight about to be lifted (see T136). A setup lists the components on that screen (see 0011), and setups already stored, and the built-in ones, don't list a picture. The picture needs the equipment in use, and the person's bar and plates, which components don't look up.

## Decision

- The load picture isn't a setup component. It has no name, option, size or colour in the setup format
- The renderer draws it once, directly above the first weight control: the first `weight-stepper`, or with none, the first `target`. A control the renderer adds or uses as a replacement brings the picture with it
- The caller passes in `values.load`: the weight in kg, the type of equipment, the plates per side for a barbell and the available weights for a machine or cable. The caller works out the plates. The components still don't look up equipment or convert units
- The picture's band is the screen's one `hero` area

## Alternatives rejected

- **A `load-picture` component that setups list**: every stored setup would lack it until someone edited it, and a setup could put it far from the control that changes it, or list it twice
- **Drawing it at the top of every screen**: in a setup with other parts first, changing the weight would change a picture that's scrolled out of sight
- **Passing the person's equipment and plates to the components**: a preview would need them too, and the components would have to pick the equipment

## Consequences

- Existing setups get the picture without edits
- A setup can't move, resize or hide the picture
- Anything that draws the workout screen passes `load`, including the layout preview with made-up values
