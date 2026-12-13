<script lang="ts" module>
	import Book from '@lucide/svelte/icons/book-open';
	import Chart from '@lucide/svelte/icons/chart-column';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Code from '@lucide/svelte/icons/code-xml';
	import Copy from '@lucide/svelte/icons/copy';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import List from '@lucide/svelte/icons/list';
	import Maximize from '@lucide/svelte/icons/maximize';
	import Minimize from '@lucide/svelte/icons/minimize';
	import Network from '@lucide/svelte/icons/network';
	import PanelRight from '@lucide/svelte/icons/panel-right';
	import Panels from '@lucide/svelte/icons/panels-top-left';
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';
	import Rotate from '@lucide/svelte/icons/rotate-ccw';
	import Search from '@lucide/svelte/icons/search';
	import Tag from '@lucide/svelte/icons/tag';
	import Terminal from '@lucide/svelte/icons/square-terminal';

	const icons = {
		book: Book,
		views: Chart,
		check: Check,
		disclose: ChevronDown,
		previous: ChevronLeft,
		next: ChevronRight,
		code: Code,
		copy: Copy,
		external: ExternalLink,
		index: List,
		expand: Maximize,
		shrink: Minimize,
		agents: Network,
		widgets: PanelRight,
		twin: Panels,
		pause: Pause,
		play: Play,
		replay: Rotate,
		search: Search,
		tag: Tag,
		terminal: Terminal,
	};
</script>

<script lang="ts">
	let {
		name,
		size = 18,
	}: { name: keyof typeof icons; size?: number } = $props();

	const Glyph = $derived(icons[name]);
</script>

<Glyph
	{size}
	aria-hidden="true"
	class="inline-block shrink-0 align-[-0.18em]"
/>
