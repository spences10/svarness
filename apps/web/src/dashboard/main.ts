import { mount } from 'svelte';
import { apply_theme } from '../client/theme.ts';
import type { WebTheme } from '../wire/index.ts';
import Dashboard from './dashboard.svelte';

// A launch link carries its credential in the fragment, never the HTTP URL.
// Exchange it once. Reloads and shared deep links use the HttpOnly cookie.
async function boot(target: HTMLElement) {
	const launch = /^#token=([a-f0-9]{64})(#\/.*)?$/.exec(
		location.hash,
	);

	if (launch)
		history.replaceState(null, '', launch[2] || '#/observability');

	const response = await fetch('/api/bootstrap', {
		headers: launch ? { 'x-svarness-token': launch[1] } : {},
	});

	if (!response.ok) throw new Error('Dashboard unavailable');

	const { theme, reduced }: { theme: WebTheme; reduced: boolean } =
		await response.json();

	apply_theme(theme, document.documentElement);
	document.documentElement.toggleAttribute(
		'data-reduced-motion',
		reduced,
	);
	mount(Dashboard, { target, props: { reduced } });
}

const dashboard_root = document.getElementById('app')!;

void boot(dashboard_root).catch(() => {
	dashboard_root.textContent =
		'Open /observability in the terminal to get a new private dashboard link.';
});
