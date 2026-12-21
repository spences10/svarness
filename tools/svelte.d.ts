// Oxlint cannot run content mappers. The Svelte checks replace this fallback with the actual components.
declare module '*.svelte' {
	const component: import('svelte/legacy').LegacyComponentType;
	export default component;
}
