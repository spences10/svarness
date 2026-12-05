import type { WebTheme } from '../wire';

// The terminal theme as CSS custom properties; the page follows the terminal.
export function theme_vars(theme: WebTheme): Record<string, string> {
	const vars: Record<string, string> = {
		'--bg': theme.background,
		'--surface': theme.surface,
		'--text': theme.text,
		'--muted': theme.muted,
		'--accent': theme.accent,
		'--border': theme.border,
		'--success': theme.success,
		'--warning': theme.warning,
		'--danger': theme.danger,
		'--user': theme.user,
		'--heading': theme.accent,
		'--link': theme.markup?.link ?? theme.accent,
		'--list': theme.markup?.list ?? theme.accent,
		'--quote': theme.markup?.quote ?? theme.muted,
		'--code': theme.markup?.code ?? theme.warning,
	};
	for (const [token, color] of Object.entries(theme.syntax))
		vars[`--syntax-${token}`] = color;
	return vars;
}

export function apply_theme(theme: WebTheme, root: HTMLElement) {
	for (const [name, value] of Object.entries(theme_vars(theme)))
		root.style.setProperty(name, value);
	root.style.colorScheme = isLight(theme.background)
		? 'light'
		: 'dark';
}

function isLight(hex: string) {
	const n = parseInt(hex.slice(1), 16);
	if (!Number.isFinite(n)) return false;
	const r = (n >> 16) & 255;
	const g = (n >> 8) & 255;
	const b = n & 255;
	return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140;
}
