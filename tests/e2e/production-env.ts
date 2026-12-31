/** The environment without what Vitest adds, which would change how the app is built and run. */
export const productionEnv = (): NodeJS.ProcessEnv => ({
	...process.env,
	NODE_ENV: 'production',
	VITEST: undefined
});
