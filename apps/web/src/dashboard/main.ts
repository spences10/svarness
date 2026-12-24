import type { ThemeData } from '@svarness/presentation';
import { mount } from 'svelte';
import '../client/app.css';
import { fetch_json } from '../client/browser.ts';
import '../client/reports.css';
import { apply_theme } from '../client/theme.ts';
import '../client/timeline.css';
import Dashboard from './dashboard.svelte';

async function boot(target: HTMLElement) {
	const launch = /^#token=([a-f0-9]{64})(#\/.*)?$/.exec(
		location.hash,
	);

	if (launch)
		history.replaceState(null, '', launch[2] || '#/observability');

	const { theme, reduced } = await fetch_json<{
		theme: ThemeData;
		reduced: boolean;
	}>('/api/bootstrap', 'Dashboard unavailable', {
		headers: launch ? { 'x-svarness-token': launch[1] } : {},
	});

	apply_theme(theme, document.documentElement);
	document.documentElement.toggleAttribute(
		'data-reduced-motion',
		reduced,
	);
	mount(Dashboard, { target });
}

const dashboard_root = document.getElementById('app')!;

void boot(dashboard_root).catch(() => {
	dashboard_root.textContent =
		'Open /observability in the terminal to get a new private dashboard link.';
});
