import {
	requireScopes,
	type StandardSchemaWithJSON,
	type ToolAnnotations
} from '@modelcontextprotocol/server';
import type { z } from 'zod';
import { getDb, type Db } from '../db/index.ts';
import type { FieldError } from '../exercises/index.ts';
import { accessLevelLabel } from '../oauth/scopes.ts';
import type { AddTool } from './tools.ts';

interface Tool<Input extends z.ZodType, Output extends z.ZodType> {
	/** A verb and what it acts on, such as `read_history`. */
	name: string;
	title: string;
	/** Tells the agent what the tool does and when to use it. */
	description: string;
	/**
	 * Every scope the tool needs, `ironaut:read` included. An app that's refused asks the person for
	 * exactly these.
	 */
	requiredScopes: readonly [string, ...string[]];
	annotations: ToolAnnotations;
	/** A strict object, so that a misspelled field is an error. */
	input: Input;
	output: Output;
	/**
	 * Does it for the token's own person. Nothing the app sends says who that is. Throw `Refused` to
	 * tell the agent what to fix.
	 */
	run(db: Db, userId: number, input: z.infer<Input>): z.infer<Output>;
}

/** For tools that change nothing and use only what's in this Ironaut. */
export const READS_ONLY: ToolAnnotations = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false
};

/** For tools that add something new, and never change or remove what's there. */
export const ADDS_ONLY: ToolAnnotations = {
	readOnlyHint: false,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false
};

/** Stops a tool with a message for the agent. Any other error is hidden from it. */
export class Refused extends Error {}

/** A refusal with a line for each field to fix. */
export const refusedFields = (errors: readonly FieldError[]) =>
	new Refused(errors.map(({ path, message }) => `${path}: ${message}`).join('\n'));

/** The one way to make a tool, so that all of them are checked and answer alike. */
export function defineTool<Input extends z.ZodType, Output extends z.ZodType>(
	tool: Tool<Input, Output>
): AddTool {
	const { name, title, description, annotations } = tool;
	const config = {
		title,
		description,
		annotations,
		inputSchema: tool.input as StandardSchemaWithJSON,
		outputSchema: tool.output as StandardSchemaWithJSON,
		scopeChallenge: requireAccess(name, tool.requiredScopes)
	};
	return (server, { userId }) => {
		server.registerTool(name, config, async (input: unknown) => {
			try {
				const result = tool.run(getDb(), userId, input as z.infer<Input>);
				return {
					// Some apps only read the text.
					content: [{ type: 'text' as const, text: JSON.stringify(result) }],
					structuredContent: result as Record<string, unknown>
				};
			} catch (error) {
				if (error instanceof Refused) return errorReply(error.message);
				console.error(`The MCP tool ${name} failed:`, error);
				return errorReply(
					"Something went wrong in Ironaut. Whoever runs it can see why in the server's log."
				);
			}
		});
	};
}

const errorReply = (text: string) => ({
	isError: true,
	content: [{ type: 'text' as const, text }]
});

/** Refuses a connection that lacks a scope, and says which access level the person has to pick. */
function requireAccess(toolName: string, requiredScopes: Tool<never, never>['requiredScopes']) {
	const findMissing = requireScopes(...requiredScopes);
	const neededLevel = accessLevelLabel(requiredScopes.join(' '));
	return (context: Parameters<typeof findMissing>[0]) => {
		const challenge = findMissing(context);
		if (!challenge) return undefined;
		const currentLevel = accessLevelLabel(context.authInfo!.scopes.join(' '));
		// This goes in a header, which can't hold double quotes.
		const errorDescription =
			`${toolName} needs the access level ${neededLevel}, and this connection has ${currentLevel}. ` +
			`To use it, the person has to connect this app to Ironaut again and pick ${neededLevel}.`;
		return { ...challenge, errorDescription };
	};
}
