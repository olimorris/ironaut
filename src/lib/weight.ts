// The only code that converts or formats weights (docs/adr/0018). It runs in the browser and on the
// server. Weights are stored in kg, and the unit is only what a person sees and types.

export const WEIGHT_UNITS = ['kg', 'lb'] as const;
export type WeightUnit = (typeof WEIGHT_UNITS)[number];

const KG_PER_LB = 0.45359237;

/** A kg weight as text in the person's unit, such as "1.25 kg" or "45 lb". */
export const formatKg = (weightKg: number, unit: WeightUnit) =>
	formatConverted(fromKg(weightKg, unit), unit);

/** As `formatKg`, for a weight that's already in the unit. */
export const formatConverted = (weight: number, unit: WeightUnit) =>
	`${toTwoDecimals(weight)} ${unit}`;

/**
 * The number to put in a field for a kg weight. It's rounded, so save the field only if the person
 * changed it. Saving it untouched would change the stored weight slightly.
 */
export const fieldNumber = (weightKg: number, unit: WeightUnit) =>
	toTwoDecimals(fromKg(weightKg, unit));

/** The kg to store for a number typed in the unit. It isn't rounded, so it shows as typed again. */
export const toKg = (typed: number, unit: WeightUnit) =>
	unit === 'kg' ? typed : typed * KG_PER_LB;

const fromKg = (weightKg: number, unit: WeightUnit) =>
	unit === 'kg' ? weightKg : weightKg / KG_PER_LB;

const toTwoDecimals = (weight: number) => Math.round(weight * 100) / 100;
