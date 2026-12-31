/**
 * The IDs of the apps that can ask to connect. Each is the web address the app publishes its details
 * at. The server fetches no other app's address, so nobody can make it fetch one of their choice.
 * Claude on the web, on the desktop and on phones all use this one.
 */
export const allowedApps: readonly string[] = ['https://claude.ai/oauth/mcp-oauth-client-metadata'];
