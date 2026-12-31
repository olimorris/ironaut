import {
	requireScopes,
	type StandardSchemaWithJSON,
	type ToolAnnotations
} from '@modelcontextprotocol/server';
import type { z } from 'zod';
import { getDb, type Db } from '../db/index.ts';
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
	/** Does it for the token's own person. Nothing the app sends says who that is. */
	run(db: Db, userId: number, input: z.infer<Input>): z.infer<Output>;
}

/** For tools that change nothing and use only what's in this Ironaut. */
export const READS_ONLY: ToolAnnotations = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false
};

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
		scopeChallenge: requireScopes(...tool.requiredScopes)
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
				console.error(`The MCP tool ${name} failed:`, error);
				const text =
					"Something went wrong in Ironaut. Whoever runs it can see why in the server's log.";
				return { isError: true, content: [{ type: 'text' as const, text }] };
			}
		});
	};
}
