import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Setup } from '#lib/setup/index.ts';

export interface CurrentSetup {
	revision: number;
	setup: Setup;
}

/** A script in place of an AI. All it can do is call the MCP tools with its key. */
export class Agent {
	private constructor(private client: Client) {}

	static async connect(origin: string, key: string) {
		const client = new Client({ name: 'scripted-agent', version: '1' });
		await client.connect(
			new StreamableHTTPClientTransport(new URL(`${origin}/mcp`), {
				requestInit: { headers: { authorization: `Bearer ${key}` } }
			})
		);
		// The client checks replies only for tools it has listed.
		await client.listTools();
		return new Agent(client);
	}

	async call<Result>(tool: string, input: Record<string, unknown> = {}): Promise<Result> {
		const reply = await this.client.callTool({ name: tool, arguments: input });
		if (reply.isError) throw new Error(`${tool} was refused: ${JSON.stringify(reply.content)}`);
		return reply.structuredContent as Result;
	}

	currentSetup() {
		return this.call<CurrentSetup>('get_setup');
	}

	/** The ID of the exercise with exactly this name. */
	async findExercise(name: string) {
		const { exercises } = await this.call<{ exercises: { id: string; name: string }[] }>(
			'search_exercises',
			{ query: name }
		);
		const match = exercises.find((exercise) => exercise.name === name);
		if (!match) {
			const names = exercises.map((exercise) => exercise.name).join(', ');
			throw new Error(`No exercise is called ${name}. The search found: ${names}`);
		}
		return match.id;
	}

	close() {
		return this.client.close();
	}
}
