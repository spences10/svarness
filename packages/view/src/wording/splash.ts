// The words under the splash sign (../splash/).

export const splash_tagline = 'A Svelte coding harness';

// The Splash setting's choices.
export const splash_choices = [
	{ value: 'on', label: 'On' },
	{ value: 'still', label: 'No animation' },
	{ value: 'off', label: 'Off' },
] as const;

// The Splash style setting's choices.
export const splash_styles = [
	{ value: 'icon', label: 'Icon' },
	{ value: 'sign', label: 'Icon and sign' },
] as const;
