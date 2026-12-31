import type { Exercise } from './exercise';

// Add exercises freely. Never change, remove or reuse an ID: setups and history hold them.
export const exercises: readonly Exercise[] = [
	// Chest
	{
		id: 'barbell-bench-press',
		name: 'Barbell Bench Press',
		equipment: 'barbell',
		mainMuscles: ['chest'],
		secondaryMuscles: ['triceps', 'front-delts']
	},
	{
		id: 'incline-barbell-bench-press',
		name: 'Incline Barbell Bench Press',
		equipment: 'barbell',
		mainMuscles: ['chest', 'front-delts'],
		secondaryMuscles: ['triceps']
	},
	{
		id: 'decline-barbell-bench-press',
		name: 'Decline Barbell Bench Press',
		equipment: 'barbell',
		mainMuscles: ['chest'],
		secondaryMuscles: ['triceps', 'front-delts']
	},
	{
		id: 'dumbbell-bench-press',
		name: 'Dumbbell Bench Press',
		equipment: 'dumbbell',
		mainMuscles: ['chest'],
		secondaryMuscles: ['triceps', 'front-delts']
	},
	{
		id: 'incline-dumbbell-bench-press',
		name: 'Incline Dumbbell Bench Press',
		equipment: 'dumbbell',
		mainMuscles: ['chest', 'front-delts'],
		secondaryMuscles: ['triceps']
	},
	{
		id: 'decline-dumbbell-bench-press',
		name: 'Decline Dumbbell Bench Press',
		equipment: 'dumbbell',
		mainMuscles: ['chest'],
		secondaryMuscles: ['triceps', 'front-delts']
	},
	{
		id: 'dumbbell-fly',
		name: 'Dumbbell Fly',
		equipment: 'dumbbell',
		mainMuscles: ['chest'],
		secondaryMuscles: ['front-delts']
	},
	{
		id: 'incline-dumbbell-fly',
		name: 'Incline Dumbbell Fly',
		equipment: 'dumbbell',
		mainMuscles: ['chest'],
		secondaryMuscles: ['front-delts']
	},
	{
		id: 'smith-machine-bench-press',
		name: 'Smith Machine Bench Press',
		equipment: 'machine',
		mainMuscles: ['chest'],
		secondaryMuscles: ['triceps', 'front-delts']
	},
	{
		id: 'smith-machine-incline-bench-press',
		name: 'Smith Machine Incline Bench Press',
		equipment: 'machine',
		mainMuscles: ['chest', 'front-delts'],
		secondaryMuscles: ['triceps']
	},
	{
		id: 'machine-chest-press',
		name: 'Machine Chest Press',
		equipment: 'machine',
		mainMuscles: ['chest'],
		secondaryMuscles: ['triceps', 'front-delts']
	},
	{
		id: 'incline-machine-chest-press',
		name: 'Incline Machine Chest Press',
		equipment: 'machine',
		mainMuscles: ['chest', 'front-delts'],
		secondaryMuscles: ['triceps']
	},
	{
		id: 'pec-deck',
		name: 'Pec Deck',
		equipment: 'machine',
		mainMuscles: ['chest'],
		secondaryMuscles: ['front-delts']
	},
	{
		id: 'cable-fly',
		name: 'Cable Fly',
		equipment: 'cable',
		mainMuscles: ['chest'],
		secondaryMuscles: ['front-delts']
	},
	{
		id: 'low-to-high-cable-fly',
		name: 'Low-to-High Cable Fly',
		equipment: 'cable',
		mainMuscles: ['chest'],
		secondaryMuscles: ['front-delts']
	},
	{
		id: 'push-up',
		name: 'Push-Up',
		equipment: 'bodyweight',
		mainMuscles: ['chest'],
		secondaryMuscles: ['triceps', 'front-delts', 'abs']
	},
	{
		id: 'chest-dip',
		name: 'Chest Dip',
		equipment: 'bodyweight',
		mainMuscles: ['chest', 'triceps'],
		secondaryMuscles: ['front-delts']
	},
	// Shoulders
	{
		id: 'overhead-press',
		name: 'Overhead Press',
		equipment: 'barbell',
		mainMuscles: ['front-delts'],
		secondaryMuscles: ['triceps', 'side-delts', 'upper-back']
	},
	{
		id: 'seated-barbell-shoulder-press',
		name: 'Seated Barbell Shoulder Press',
		equipment: 'barbell',
		mainMuscles: ['front-delts'],
		secondaryMuscles: ['triceps', 'side-delts']
	},
	{
		id: 'push-press',
		name: 'Push Press',
		equipment: 'barbell',
		mainMuscles: ['front-delts'],
		secondaryMuscles: ['triceps', 'side-delts', 'quads', 'glutes']
	},
	{
		id: 'barbell-upright-row',
		name: 'Barbell Upright Row',
		equipment: 'barbell',
		mainMuscles: ['side-delts', 'traps'],
		secondaryMuscles: ['biceps']
	},
	{
		id: 'dumbbell-shoulder-press',
		name: 'Dumbbell Shoulder Press',
		equipment: 'dumbbell',
		mainMuscles: ['front-delts'],
		secondaryMuscles: ['triceps', 'side-delts']
	},
	{
		id: 'arnold-press',
		name: 'Arnold Press',
		equipment: 'dumbbell',
		mainMuscles: ['front-delts'],
		secondaryMuscles: ['triceps', 'side-delts']
	},
	{
		id: 'dumbbell-lateral-raise',
		name: 'Dumbbell Lateral Raise',
		equipment: 'dumbbell',
		mainMuscles: ['side-delts'],
		secondaryMuscles: ['traps']
	},
	{
		id: 'dumbbell-front-raise',
		name: 'Dumbbell Front Raise',
		equipment: 'dumbbell',
		mainMuscles: ['front-delts'],
		secondaryMuscles: ['side-delts']
	},
	{
		id: 'dumbbell-reverse-fly',
		name: 'Dumbbell Reverse Fly',
		equipment: 'dumbbell',
		mainMuscles: ['rear-delts'],
		secondaryMuscles: ['upper-back']
	},
	{
		id: 'machine-shoulder-press',
		name: 'Machine Shoulder Press',
		equipment: 'machine',
		mainMuscles: ['front-delts'],
		secondaryMuscles: ['triceps', 'side-delts']
	},
	{
		id: 'machine-lateral-raise',
		name: 'Machine Lateral Raise',
		equipment: 'machine',
		mainMuscles: ['side-delts'],
		secondaryMuscles: ['traps']
	},
	{
		id: 'reverse-pec-deck',
		name: 'Reverse Pec Deck',
		equipment: 'machine',
		mainMuscles: ['rear-delts'],
		secondaryMuscles: ['upper-back']
	},
	{
		id: 'cable-lateral-raise',
		name: 'Cable Lateral Raise',
		equipment: 'cable',
		mainMuscles: ['side-delts'],
		secondaryMuscles: ['traps']
	},
	{
		id: 'cable-reverse-fly',
		name: 'Cable Reverse Fly',
		equipment: 'cable',
		mainMuscles: ['rear-delts'],
		secondaryMuscles: ['upper-back']
	},
	{
		id: 'face-pull',
		name: 'Face Pull',
		equipment: 'cable',
		mainMuscles: ['rear-delts', 'upper-back'],
		secondaryMuscles: ['traps', 'biceps']
	},
	// Triceps
	{
		id: 'close-grip-bench-press',
		name: 'Close-Grip Bench Press',
		equipment: 'barbell',
		mainMuscles: ['triceps'],
		secondaryMuscles: ['chest', 'front-delts']
	},
	{
		id: 'skull-crusher',
		name: 'Skull Crusher',
		equipment: 'barbell',
		mainMuscles: ['triceps'],
		secondaryMuscles: []
	},
	{
		id: 'dumbbell-overhead-triceps-extension',
		name: 'Dumbbell Overhead Triceps Extension',
		equipment: 'dumbbell',
		mainMuscles: ['triceps'],
		secondaryMuscles: []
	},
	{
		id: 'dumbbell-kickback',
		name: 'Dumbbell Kickback',
		equipment: 'dumbbell',
		mainMuscles: ['triceps'],
		secondaryMuscles: []
	},
	{
		id: 'machine-triceps-extension',
		name: 'Machine Triceps Extension',
		equipment: 'machine',
		mainMuscles: ['triceps'],
		secondaryMuscles: []
	},
	{
		id: 'machine-dip',
		name: 'Machine Dip',
		equipment: 'machine',
		mainMuscles: ['triceps'],
		secondaryMuscles: ['chest', 'front-delts']
	},
	{
		id: 'triceps-pushdown',
		name: 'Triceps Pushdown',
		equipment: 'cable',
		mainMuscles: ['triceps'],
		secondaryMuscles: []
	},
	{
		id: 'rope-triceps-pushdown',
		name: 'Rope Triceps Pushdown',
		equipment: 'cable',
		mainMuscles: ['triceps'],
		secondaryMuscles: []
	},
	{
		id: 'cable-overhead-triceps-extension',
		name: 'Cable Overhead Triceps Extension',
		equipment: 'cable',
		mainMuscles: ['triceps'],
		secondaryMuscles: []
	},
	{
		id: 'triceps-dip',
		name: 'Triceps Dip',
		equipment: 'bodyweight',
		mainMuscles: ['triceps'],
		secondaryMuscles: ['chest', 'front-delts']
	},
	{
		id: 'bench-dip',
		name: 'Bench Dip',
		equipment: 'bodyweight',
		mainMuscles: ['triceps'],
		secondaryMuscles: ['chest', 'front-delts']
	},
	{
		id: 'diamond-push-up',
		name: 'Diamond Push-Up',
		equipment: 'bodyweight',
		mainMuscles: ['triceps'],
		secondaryMuscles: ['chest', 'front-delts']
	},
	// Back
	{
		id: 'deadlift',
		name: 'Deadlift',
		equipment: 'barbell',
		mainMuscles: ['glutes', 'hamstrings', 'lower-back'],
		secondaryMuscles: ['quads', 'upper-back', 'traps', 'forearms']
	},
	{
		id: 'rack-pull',
		name: 'Rack Pull',
		equipment: 'barbell',
		mainMuscles: ['lower-back', 'glutes', 'traps'],
		secondaryMuscles: ['hamstrings', 'upper-back', 'forearms']
	},
	{
		id: 'barbell-row',
		name: 'Barbell Row',
		equipment: 'barbell',
		mainMuscles: ['upper-back', 'lats'],
		secondaryMuscles: ['rear-delts', 'biceps', 'lower-back']
	},
	{
		id: 'pendlay-row',
		name: 'Pendlay Row',
		equipment: 'barbell',
		mainMuscles: ['upper-back', 'lats'],
		secondaryMuscles: ['rear-delts', 'biceps', 'lower-back']
	},
	{
		id: 't-bar-row',
		name: 'T-Bar Row',
		equipment: 'barbell',
		mainMuscles: ['upper-back', 'lats'],
		secondaryMuscles: ['rear-delts', 'biceps', 'lower-back']
	},
	{
		id: 'barbell-shrug',
		name: 'Barbell Shrug',
		equipment: 'barbell',
		mainMuscles: ['traps'],
		secondaryMuscles: ['forearms']
	},
	{
		id: 'dumbbell-row',
		name: 'Dumbbell Row',
		equipment: 'dumbbell',
		mainMuscles: ['lats', 'upper-back'],
		secondaryMuscles: ['rear-delts', 'biceps']
	},
	{
		id: 'chest-supported-dumbbell-row',
		name: 'Chest-Supported Dumbbell Row',
		equipment: 'dumbbell',
		mainMuscles: ['upper-back', 'lats'],
		secondaryMuscles: ['rear-delts', 'biceps']
	},
	{
		id: 'dumbbell-pullover',
		name: 'Dumbbell Pullover',
		equipment: 'dumbbell',
		mainMuscles: ['lats'],
		secondaryMuscles: ['chest', 'triceps']
	},
	{
		id: 'dumbbell-shrug',
		name: 'Dumbbell Shrug',
		equipment: 'dumbbell',
		mainMuscles: ['traps'],
		secondaryMuscles: ['forearms']
	},
	{
		id: 'machine-row',
		name: 'Machine Row',
		equipment: 'machine',
		mainMuscles: ['upper-back', 'lats'],
		secondaryMuscles: ['rear-delts', 'biceps']
	},
	{
		id: 'chest-supported-t-bar-row',
		name: 'Chest-Supported T-Bar Row',
		equipment: 'machine',
		mainMuscles: ['upper-back', 'lats'],
		secondaryMuscles: ['rear-delts', 'biceps']
	},
	{
		id: 'machine-pulldown',
		name: 'Machine Pulldown',
		equipment: 'machine',
		mainMuscles: ['lats'],
		secondaryMuscles: ['biceps', 'upper-back']
	},
	{
		id: 'machine-pullover',
		name: 'Machine Pullover',
		equipment: 'machine',
		mainMuscles: ['lats'],
		secondaryMuscles: ['chest', 'triceps']
	},
	{
		id: 'assisted-pull-up',
		name: 'Assisted Pull-Up',
		equipment: 'machine',
		mainMuscles: ['lats'],
		secondaryMuscles: ['biceps', 'upper-back']
	},
	{
		id: 'machine-shrug',
		name: 'Machine Shrug',
		equipment: 'machine',
		mainMuscles: ['traps'],
		secondaryMuscles: ['forearms']
	},
	{
		id: 'lat-pulldown',
		name: 'Lat Pulldown',
		equipment: 'cable',
		mainMuscles: ['lats'],
		secondaryMuscles: ['biceps', 'upper-back']
	},
	{
		id: 'close-grip-lat-pulldown',
		name: 'Close-Grip Lat Pulldown',
		equipment: 'cable',
		mainMuscles: ['lats'],
		secondaryMuscles: ['biceps', 'upper-back']
	},
	{
		id: 'underhand-lat-pulldown',
		name: 'Underhand Lat Pulldown',
		equipment: 'cable',
		mainMuscles: ['lats'],
		secondaryMuscles: ['biceps', 'upper-back']
	},
	{
		id: 'seated-cable-row',
		name: 'Seated Cable Row',
		equipment: 'cable',
		mainMuscles: ['upper-back', 'lats'],
		secondaryMuscles: ['rear-delts', 'biceps']
	},
	{
		id: 'straight-arm-pulldown',
		name: 'Straight-Arm Pulldown',
		equipment: 'cable',
		mainMuscles: ['lats'],
		secondaryMuscles: ['triceps']
	},
	{
		id: 'pull-up',
		name: 'Pull-Up',
		equipment: 'bodyweight',
		mainMuscles: ['lats'],
		secondaryMuscles: ['biceps', 'upper-back', 'forearms']
	},
	{
		id: 'chin-up',
		name: 'Chin-Up',
		equipment: 'bodyweight',
		mainMuscles: ['lats', 'biceps'],
		secondaryMuscles: ['upper-back', 'forearms']
	},
	{
		id: 'inverted-row',
		name: 'Inverted Row',
		equipment: 'bodyweight',
		mainMuscles: ['upper-back', 'lats'],
		secondaryMuscles: ['rear-delts', 'biceps']
	},
	{
		id: 'back-extension',
		name: 'Back Extension',
		equipment: 'bodyweight',
		mainMuscles: ['lower-back'],
		secondaryMuscles: ['glutes', 'hamstrings']
	},
	// Biceps and forearms
	{
		id: 'barbell-curl',
		name: 'Barbell Curl',
		equipment: 'barbell',
		mainMuscles: ['biceps'],
		secondaryMuscles: ['forearms']
	},
	{
		id: 'ez-bar-curl',
		name: 'EZ-Bar Curl',
		equipment: 'barbell',
		mainMuscles: ['biceps'],
		secondaryMuscles: ['forearms']
	},
	{
		id: 'ez-bar-preacher-curl',
		name: 'EZ-Bar Preacher Curl',
		equipment: 'barbell',
		mainMuscles: ['biceps'],
		secondaryMuscles: ['forearms']
	},
	{
		id: 'reverse-barbell-curl',
		name: 'Reverse Barbell Curl',
		equipment: 'barbell',
		mainMuscles: ['forearms'],
		secondaryMuscles: ['biceps']
	},
	{
		id: 'barbell-wrist-curl',
		name: 'Barbell Wrist Curl',
		equipment: 'barbell',
		mainMuscles: ['forearms'],
		secondaryMuscles: []
	},
	{
		id: 'dumbbell-curl',
		name: 'Dumbbell Curl',
		equipment: 'dumbbell',
		mainMuscles: ['biceps'],
		secondaryMuscles: ['forearms']
	},
	{
		id: 'incline-dumbbell-curl',
		name: 'Incline Dumbbell Curl',
		equipment: 'dumbbell',
		mainMuscles: ['biceps'],
		secondaryMuscles: ['forearms']
	},
	{
		id: 'hammer-curl',
		name: 'Hammer Curl',
		equipment: 'dumbbell',
		mainMuscles: ['biceps', 'forearms'],
		secondaryMuscles: []
	},
	{
		id: 'concentration-curl',
		name: 'Concentration Curl',
		equipment: 'dumbbell',
		mainMuscles: ['biceps'],
		secondaryMuscles: ['forearms']
	},
	{
		id: 'machine-curl',
		name: 'Machine Curl',
		equipment: 'machine',
		mainMuscles: ['biceps'],
		secondaryMuscles: ['forearms']
	},
	{
		id: 'machine-preacher-curl',
		name: 'Machine Preacher Curl',
		equipment: 'machine',
		mainMuscles: ['biceps'],
		secondaryMuscles: ['forearms']
	},
	{
		id: 'cable-curl',
		name: 'Cable Curl',
		equipment: 'cable',
		mainMuscles: ['biceps'],
		secondaryMuscles: ['forearms']
	},
	{
		id: 'rope-hammer-curl',
		name: 'Rope Hammer Curl',
		equipment: 'cable',
		mainMuscles: ['biceps', 'forearms'],
		secondaryMuscles: []
	},
	// Legs
	{
		id: 'barbell-squat',
		name: 'Barbell Squat',
		equipment: 'barbell',
		mainMuscles: ['quads', 'glutes'],
		secondaryMuscles: ['adductors', 'lower-back', 'hamstrings']
	},
	{
		id: 'front-squat',
		name: 'Front Squat',
		equipment: 'barbell',
		mainMuscles: ['quads'],
		secondaryMuscles: ['glutes', 'upper-back', 'abs']
	},
	{
		id: 'romanian-deadlift',
		name: 'Romanian Deadlift',
		equipment: 'barbell',
		mainMuscles: ['hamstrings', 'glutes'],
		secondaryMuscles: ['lower-back', 'forearms']
	},
	{
		id: 'sumo-deadlift',
		name: 'Sumo Deadlift',
		equipment: 'barbell',
		mainMuscles: ['glutes', 'quads', 'adductors'],
		secondaryMuscles: ['hamstrings', 'lower-back', 'traps', 'forearms']
	},
	{
		id: 'trap-bar-deadlift',
		name: 'Trap Bar Deadlift',
		equipment: 'barbell',
		mainMuscles: ['quads', 'glutes'],
		secondaryMuscles: ['hamstrings', 'lower-back', 'traps', 'forearms']
	},
	{
		id: 'good-morning',
		name: 'Good Morning',
		equipment: 'barbell',
		mainMuscles: ['hamstrings', 'lower-back'],
		secondaryMuscles: ['glutes']
	},
	{
		id: 'barbell-hip-thrust',
		name: 'Barbell Hip Thrust',
		equipment: 'barbell',
		mainMuscles: ['glutes'],
		secondaryMuscles: ['hamstrings']
	},
	{
		id: 'barbell-lunge',
		name: 'Barbell Lunge',
		equipment: 'barbell',
		mainMuscles: ['quads', 'glutes'],
		secondaryMuscles: ['hamstrings', 'adductors']
	},
	{
		id: 'standing-barbell-calf-raise',
		name: 'Standing Barbell Calf Raise',
		equipment: 'barbell',
		mainMuscles: ['calves'],
		secondaryMuscles: []
	},
	{
		id: 'goblet-squat',
		name: 'Goblet Squat',
		equipment: 'dumbbell',
		mainMuscles: ['quads', 'glutes'],
		secondaryMuscles: ['adductors', 'abs']
	},
	{
		id: 'dumbbell-romanian-deadlift',
		name: 'Dumbbell Romanian Deadlift',
		equipment: 'dumbbell',
		mainMuscles: ['hamstrings', 'glutes'],
		secondaryMuscles: ['lower-back', 'forearms']
	},
	{
		id: 'dumbbell-lunge',
		name: 'Dumbbell Lunge',
		equipment: 'dumbbell',
		mainMuscles: ['quads', 'glutes'],
		secondaryMuscles: ['hamstrings', 'adductors']
	},
	{
		id: 'bulgarian-split-squat',
		name: 'Bulgarian Split Squat',
		equipment: 'dumbbell',
		mainMuscles: ['quads', 'glutes'],
		secondaryMuscles: ['hamstrings', 'adductors']
	},
	{
		id: 'dumbbell-step-up',
		name: 'Dumbbell Step-Up',
		equipment: 'dumbbell',
		mainMuscles: ['quads', 'glutes'],
		secondaryMuscles: ['hamstrings']
	},
	{
		id: 'dumbbell-calf-raise',
		name: 'Dumbbell Calf Raise',
		equipment: 'dumbbell',
		mainMuscles: ['calves'],
		secondaryMuscles: []
	},
	{
		id: 'leg-press',
		name: 'Leg Press',
		equipment: 'machine',
		mainMuscles: ['quads', 'glutes'],
		secondaryMuscles: ['hamstrings', 'adductors']
	},
	{
		id: 'hack-squat',
		name: 'Hack Squat',
		equipment: 'machine',
		mainMuscles: ['quads'],
		secondaryMuscles: ['glutes']
	},
	{
		id: 'smith-machine-squat',
		name: 'Smith Machine Squat',
		equipment: 'machine',
		mainMuscles: ['quads', 'glutes'],
		secondaryMuscles: ['adductors', 'hamstrings']
	},
	{
		id: 'leg-extension',
		name: 'Leg Extension',
		equipment: 'machine',
		mainMuscles: ['quads'],
		secondaryMuscles: []
	},
	{
		id: 'lying-leg-curl',
		name: 'Lying Leg Curl',
		equipment: 'machine',
		mainMuscles: ['hamstrings'],
		secondaryMuscles: ['calves']
	},
	{
		id: 'seated-leg-curl',
		name: 'Seated Leg Curl',
		equipment: 'machine',
		mainMuscles: ['hamstrings'],
		secondaryMuscles: ['calves']
	},
	{
		id: 'machine-hip-thrust',
		name: 'Machine Hip Thrust',
		equipment: 'machine',
		mainMuscles: ['glutes'],
		secondaryMuscles: ['hamstrings']
	},
	{
		id: 'hip-adduction',
		name: 'Hip Adduction',
		equipment: 'machine',
		mainMuscles: ['adductors'],
		secondaryMuscles: []
	},
	{
		id: 'hip-abduction',
		name: 'Hip Abduction',
		equipment: 'machine',
		mainMuscles: ['abductors'],
		secondaryMuscles: ['glutes']
	},
	{
		id: 'standing-calf-raise',
		name: 'Standing Calf Raise',
		equipment: 'machine',
		mainMuscles: ['calves'],
		secondaryMuscles: []
	},
	{
		id: 'seated-calf-raise',
		name: 'Seated Calf Raise',
		equipment: 'machine',
		mainMuscles: ['calves'],
		secondaryMuscles: []
	},
	{
		id: 'leg-press-calf-raise',
		name: 'Leg Press Calf Raise',
		equipment: 'machine',
		mainMuscles: ['calves'],
		secondaryMuscles: []
	},
	{
		id: 'cable-pull-through',
		name: 'Cable Pull-Through',
		equipment: 'cable',
		mainMuscles: ['glutes', 'hamstrings'],
		secondaryMuscles: ['lower-back']
	},
	{
		id: 'cable-glute-kickback',
		name: 'Cable Glute Kickback',
		equipment: 'cable',
		mainMuscles: ['glutes'],
		secondaryMuscles: ['hamstrings']
	},
	{
		id: 'bodyweight-squat',
		name: 'Bodyweight Squat',
		equipment: 'bodyweight',
		mainMuscles: ['quads', 'glutes'],
		secondaryMuscles: ['adductors']
	},
	{
		id: 'walking-lunge',
		name: 'Walking Lunge',
		equipment: 'bodyweight',
		mainMuscles: ['quads', 'glutes'],
		secondaryMuscles: ['hamstrings', 'adductors']
	},
	{
		id: 'glute-bridge',
		name: 'Glute Bridge',
		equipment: 'bodyweight',
		mainMuscles: ['glutes'],
		secondaryMuscles: ['hamstrings']
	},
	{
		id: 'nordic-hamstring-curl',
		name: 'Nordic Hamstring Curl',
		equipment: 'bodyweight',
		mainMuscles: ['hamstrings'],
		secondaryMuscles: ['glutes', 'calves']
	},
	// Core
	{
		id: 'machine-crunch',
		name: 'Machine Crunch',
		equipment: 'machine',
		mainMuscles: ['abs'],
		secondaryMuscles: []
	},
	{
		id: 'cable-crunch',
		name: 'Cable Crunch',
		equipment: 'cable',
		mainMuscles: ['abs'],
		secondaryMuscles: ['obliques']
	},
	{
		id: 'cable-woodchop',
		name: 'Cable Woodchop',
		equipment: 'cable',
		mainMuscles: ['obliques'],
		secondaryMuscles: ['abs']
	},
	{
		id: 'crunch',
		name: 'Crunch',
		equipment: 'bodyweight',
		mainMuscles: ['abs'],
		secondaryMuscles: []
	},
	{
		id: 'sit-up',
		name: 'Sit-Up',
		equipment: 'bodyweight',
		mainMuscles: ['abs'],
		secondaryMuscles: ['obliques']
	},
	{
		id: 'hanging-leg-raise',
		name: 'Hanging Leg Raise',
		equipment: 'bodyweight',
		mainMuscles: ['abs'],
		secondaryMuscles: ['obliques', 'forearms']
	},
	{
		id: 'ab-wheel-rollout',
		name: 'Ab Wheel Rollout',
		equipment: 'bodyweight',
		mainMuscles: ['abs'],
		secondaryMuscles: ['lats', 'obliques']
	}
];
