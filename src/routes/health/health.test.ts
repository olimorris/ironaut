import { expect, test } from 'vitest';
import { GET } from './+server';

test('GET /health returns 200', async () => {
	const response = await GET({} as Parameters<typeof GET>[0]);

	expect(response.status).toBe(200);
});
