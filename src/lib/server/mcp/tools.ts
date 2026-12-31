import type { McpServer } from '@modelcontextprotocol/server';
import { createExercise } from './create-exercise.ts';
import { getSchema } from './get-schema.ts';
import { getSetup } from './get-setup.ts';
import { logWorkout } from './log-workout.ts';
import { previewChange } from './preview-change.ts';
import { proposeChange } from './propose-change.ts';
import { readHistory } from './read-history.ts';
import { searchExercises } from './search-exercises.ts';

/** Whose data a request to `/mcp` may use, and what it may do. Both come from its access token. */
export interface Caller {
	userId: number;
	scopes: readonly string[];
}

/**
 * Adds one tool to the server that answers a caller's request. The tool uses the caller's data only,
 * whatever the app sends, and checks that the caller has the scopes it needs. Make one with
 * `defineTool`.
 */
export type AddTool = (server: McpServer, caller: Caller) => void;

/** Every tool that apps are offered. */
export const tools: readonly AddTool[] = [
	getSchema,
	getSetup,
	proposeChange,
	previewChange,
	searchExercises,
	createExercise,
	readHistory,
	logWorkout
];
