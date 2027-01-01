# Reference

For anyone who builds on Ironaut: an agent, a client, or another rule engine. To use Ironaut, read the [guides](../guide/README.md).

- [Setup format](setup-format.md): the `ironaut/1` file, and the file that exports it
- [Workout screen](workout-screen.md): every component and its options
- [Progression rules](progression.md): conditions, results, and what increase, reps, decline and comparable sessions mean
- [Shared test cases](rule-cases.md): how to show that another rule engine matches
- [API](api.md): the routes under `/api/v1/`

These pages describe the newest code on `main`. Every example setup in them is checked by a test.

Agents don't need to read them to write a setup: the `get_schema` tool returns the format as a JSON Schema, the rules it can't express, and three complete examples.
