/** What to run or paste so that each agent sends the key to `/mcp`. */
export function agentSetup(mcpAddress: string, key: string) {
	const header = `Authorization: Bearer ${key}`;
	return {
		// `--header` takes several values, so it goes last.
		claudeCode: `claude mcp add --transport http --scope user ironaut ${mcpAddress} --header "${header}"`,
		codex: `export IRONAUT_KEY="${key}"
codex mcp add ironaut --url ${mcpAddress} --bearer-token-env-var IRONAUT_KEY`,
		codexConfig: `[mcp_servers.ironaut]
url = "${mcpAddress}"
bearer_token_env_var = "IRONAUT_KEY"`,
		/** For any other tool. */
		header
	};
}
