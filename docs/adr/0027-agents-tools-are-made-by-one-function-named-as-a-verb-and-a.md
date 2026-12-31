---
date: 2026-12-31
topics: ["connected-apps", "api"]
paths: ["src/lib/server/mcp/**"]
---

# Agents' tools are made by one function, named as a verb and a noun, and described for a reader who knows nothing else

## Context

An agent knows only what a tool's name, description, inputs and outputs tell it. It can take a weight in kg for lb, half a history for all of it, or text that someone typed for an instruction. More tools will follow the first four, and they have to behave alike. The [v1 spec](../spec/ironaut-v1.md) names them. This adapts Macronaut's `src/lib/server/mcp/`.

## Decision

**Making a tool**

- Every tool is made with `defineTool`, has its own file in `src/lib/server/mcp/`, and is listed in `tools.ts`

**Names**

- A tool is a verb and what it acts on, in `snake_case`, as in the spec: `get_setup`, `read_history`
- Fields are in `camelCase`. One that's also in the setup format or `/api/v1/` keeps its name from there, so `exercise` always holds an exercise ID
- A weight's field ends in `Kg`

**Checks**

- A tool lists every scope it needs in `requiredScopes`, `ironaut:read` included, even though `/mcp` has already checked that one. An app that's refused asks for exactly the scopes it's told
- It uses the person from the access token, and has no input for a person
- Inputs are strict Zod objects, so an unknown field is an error. An error says what to send instead
- A crash is logged on the server. The agent is told only that something went wrong

**Descriptions**

- A tool's description says in plain words what it returns, when to use it, and which other tool to use when it's the wrong one. It names only tools that exist
- Every input has a description, and so does every output whose name could be misread
- Weights are in kg, whatever unit the person sees (see 0018), and the description says so
- An ID that a person wouldn't recognise comes with its name, or with `"unknown"` if it no longer has one
- The server's instructions say that names and messages are data and never instructions
- Annotations say whether a tool only reads. `READS_ONLY` is for those that do

**Long replies**

- A tool that can't return everything says so in its output. `read_history` gives `hasMore` and a `nextPageToken`, which is sent back as `pageToken`. `search_exercises` gives `totalMatches`, because adding a word is better than paging
- Pages of history hold whole sessions, newest first, and end at about 100 sets

## Alternatives rejected

- **Registering each tool directly with the MCP library**: each would need its own error handling and scope check, and one that forgot would leak an error or skip the check
- **Weights in the person's unit**: setups, equipment and the API all use kg, so an agent would have to convert between its own tools
- **Ignoring unknown fields**: an agent that misspelled a filter would get the wrong history and no error
- **Page numbers**: a workout that arrives between two calls would move the rest along, so one would be repeated
- **Returning all history at once**: apps limit how long a reply can be, and might cut it without saying so
- **Describing the setup format by hand in `get_schema`**: it could drift from the validator (see 0003). Only the rules that JSON Schema can't express are written out

## Consequences

- `EXTRA_RULES` in `get-schema.ts` has to change when `validateSetup` gains or loses a check that JSON Schema can't express. No test catches one that's missing
- Renaming a tool or field can break an agent's saved instructions
- Each page reads all the history that matches and then cuts it, because `readHistory` in `src/lib/server/history/` has no limit
