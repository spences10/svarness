import {
	is_light,
	theme_vars,
	type ThemeData,
} from '@svarness/presentation';

export function apply_theme(theme: ThemeData, root: HTMLElement) {
	for (const [name, value] of Object.entries(theme_vars(theme)))
		root.style.setProperty(name, value);
	root.style.colorScheme = is_light(theme.background)
		? 'light'
		: 'dark';
}
