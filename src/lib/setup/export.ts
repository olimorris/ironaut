import { z } from 'zod';
import { EQUIPMENT_TYPES, MUSCLES } from '../exercises/exercise';
import { setupSchema } from './schema';

// The file a person downloads to share their setup. It's an allow list: anything about a person
// that isn't named here stays on their server.

export const SETUP_EXPORT_FORMAT = 'ironaut-export/1';

const muscles = z.array(z.enum(MUSCLES));

const exportedExercise = z.strictObject({
	id: z.string().regex(/^custom-[0-9a-f]{16}$/),
	name: z.string().min(1),
	equipment: z.enum(EQUIPMENT_TYPES),
	mainMuscles: muscles.min(1),
	secondaryMuscles: muscles
});

/** Checks the file's structure only. `validateSetup` still has to check the setup's references. */
export const setupExportSchema = z.strictObject({
	format: z.literal(SETUP_EXPORT_FORMAT),
	setup: setupSchema,
	/** The custom exercises the setup uses. Built-in ones are on every server. */
	exercises: z.array(exportedExercise)
});

export type SetupExport = z.infer<typeof setupExportSchema>;
