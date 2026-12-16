import { theme_slug, type SiteTheme } from '#lib/themes.ts';
import { is_light, theme_vars, themes } from '@svarness/presentation';

const declarations = (vars: Record<string, string>) =>
	Object.entries(vars)
		.map(([name, value]) => `${name}:${value}`)
		.join(';');

export const theme_css = themes
	.map(
		(theme) =>
			`:root[data-theme='${theme_slug(theme.name)}']{${declarations({
				...theme_vars(theme),
				'--syntax-keyword-style': theme.styles?.keyword?.italic
					? 'italic'
					: 'normal',
				'--syntax-comment-style': theme.styles?.comment?.italic
					? 'italic'
					: 'normal',
				'--syntax-function-weight': theme.styles?.function?.bold
					? '700'
					: 'normal',
				'color-scheme': is_light(theme.background) ? 'light' : 'dark',
			})}}`,
	)
	.join('\n');

export const site_themes: readonly SiteTheme[] = themes.map(
	(theme) => ({
		slug: theme_slug(theme.name),
		name: theme.name,
		background: theme.background,
		accent: theme.accent,
	}),
);
