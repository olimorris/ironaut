import type { McpServer } from '@modelcontextprotocol/server';

/** Whose data a request to `/mcp` may use, and what it may do. Both come from its access token. */
export interface Caller {
	userId: number;
	scopes: readonly string[];
}

/**
 * Adds one tool to the server that answers a caller's request. The tool uses the caller's data only,
 * whatever the app sends, and checks that the caller has the scopes it needs.
 */
export type AddTool = (server: McpServer, caller: Caller) => void;

/** Every tool that apps are offered. */
export const tools: readonly AddTool[] = [];
