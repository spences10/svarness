import { is_light, theme_vars } from '@svarness/view';
import type { WebTheme } from '../wire/index.ts';

export function apply_theme(theme: WebTheme, root: HTMLElement) {
	for (const [name, value] of Object.entries(theme_vars(theme)))
		root.style.setProperty(name, value);
	root.style.colorScheme = is_light(theme.background)
		? 'light'
		: 'dark';
}
