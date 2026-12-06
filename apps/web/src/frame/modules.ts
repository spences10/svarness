// What a view's script may import inside a frame. The frame runtime
// (runtime.ts) puts these modules on globalThis; the server links each view
// against this list (../views.ts), so the two must agree.
export const FRAME_MODULES = [
	'svelte/internal/client',
	'svelte/internal/disclose-version',
	'svelte/internal/init-operations',
	'@svarness/ui',
	'@svarness/ui/ViewCallout.svelte',
	'@svarness/ui/ViewChart.svelte',
	'@svarness/ui/ViewTree.svelte',
	'@svarness/ui/ViewProgress.svelte',
	'@svarness/ui/ViewLink.svelte',
	'@svarness/views/runtime',
] as const;

// The runtime's entry point a view's script calls with its component.
export const FRAME_START = 'svarness.frame-start';
