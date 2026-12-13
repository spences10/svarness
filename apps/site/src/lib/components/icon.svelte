<script lang="ts" module>
	/** The site's controls share a 24-unit grid. Accessible names belong to the controls. */
	const paths = {
		search:
			'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM15.2 15.2 21 21',
		external:
			'M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M15 3h6v6M21 3 10 14',
		book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1Zm0 0v14',
		index: 'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',
		terminal:
			'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM6 9l3 3-3 3m6 0h5',
		code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
		tag: 'M3 4a1 1 0 0 1 1-1h8l9 9a1.4 1.4 0 0 1 0 2l-7 7a1.4 1.4 0 0 1-2 0l-9-9ZM9.5 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z',
		copy: 'M9 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Zm7-4V3H5a2 2 0 0 0-2 2v10',
		check: 'm4 12 5 5L20 6',
		previous: 'm15 5-7 7 7 7',
		next: 'm9 5 7 7-7 7',
		disclose: 'm5 9 7 7 7-7',
		twin: 'M13 6V4H3v14h4M11 8h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H11a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1ZM10 12h12',
		widgets: 'M3 4h18v16H3Zm11 0v16M6.5 9h4m-4 4h2M14 11h7',
		views: 'M3 3v16a2 2 0 0 0 2 2h16M8 16v-5m5 5V5m5 11V9',
		agents:
			'M13 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM7 19a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm15 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM10 8v2a2 2 0 0 0 2 2h5.5a2 2 0 0 1 2 2v2.5M10 10a2 2 0 0 1-2 2H6.5a2 2 0 0 0-2 2v2.5',
		replay: 'M4 4v6h6M4 10a8 8 0 1 1 1 7',
		expand: 'M3 9V3h6m12 6V3h-6M3 15v6h6m12-6v6h-6',
		shrink: 'M9 3v6H3m12-6v6h6M9 21v-6H3m12 6v-6h6',
		pause: 'M6 4h4v16H6zm8 0h4v16h-4z',
		play: 'M6 4Q6 2 8 3l13 8q1.5 1 0 2L8 21q-2 1-2-1Z',
	};
</script>

<script lang="ts">
	let {
		name,
		size = 18,
	}: { name: keyof typeof paths; size?: number } = $props();

	const solid = $derived(name === 'play' || name === 'pause');
</script>

<svg
	aria-hidden="true"
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill={solid ? 'currentColor' : 'none'}
	stroke={solid ? 'none' : 'currentColor'}
	stroke-width="1.8"
	stroke-linecap="round"
	stroke-linejoin="round"
>
	<path d={paths[name]} />
</svg>

<style>
	svg {
		flex: none;
		display: inline-block;
		vertical-align: -0.18em;
	}
</style>
