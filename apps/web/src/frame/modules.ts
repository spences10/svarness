// What a view's script may import inside a frame. The frame runtime
// (runtime.ts) puts these modules on globalThis; the server links each view
// against this list (../views.ts), so the two must agree.
export const frame_modules = [
	'svelte/internal/client',
	'svelte/internal/disclose-version',
	'svelte/internal/init-operations',
	'@svarness/ui',
	'@svarness/ui/view-callout.svelte',
	'@svarness/ui/view-chart.svelte',
	'@svarness/ui/view-tree.svelte',
	'@svarness/ui/view-progress.svelte',
	'@svarness/ui/view-link.svelte',
	'@svarness/ui/view-cut.svelte',
	'@svarness/views/runtime',
] as const;

// The runtime's entry point a view's script calls with its component.
export const frame_start = 'svarness.frame-start';
