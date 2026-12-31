import { expect, test } from 'vitest';
import { hasNavigation } from '#lib/ui/navigation.ts';

test.each(['/(auth)/setup', '/(auth)/sign-in'])('%s has no navigation', (routeId) => {
	expect(hasNavigation(routeId)).toBe(false);
});
