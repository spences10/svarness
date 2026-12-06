// The view component a frame bundle is built around (see ../views.ts).
declare module 'sth:view' {
	import type { Component } from 'svelte';
	const View: Component<{ data: unknown }>;
	export default View;
}
