// The words on the splash (../splash/) and in its setting.

// The Splash setting's choices.
export const splash_choices = [
	{ value: 'on', label: 'On' },
	{ value: 'still', label: 'No animation' },
	{ value: 'off', label: 'Off' },
] as const;

// What each line under the sign is called.
export const splash_labels = {
	version: 'version',
	runtime: 'runtime',
	workspace: 'workspace',
} as const;
