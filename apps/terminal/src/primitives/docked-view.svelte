<script lang="ts">
	import type { Theme } from '@svarness/presentation';
	import {
		prompt_user,
		type ExtensionHost,
	} from '../extensions/extension.ts';
	import type { SideView } from '../extensions/side-view.svelte.ts';
	import View from '../extensions/view.svelte';

	let {
		item,
		active,
		activate,
		open_panel,
		theme,
	}: {
		item: SideView;
		active: boolean;
		activate: () => void;
		open_panel: ExtensionHost['open_panel'];
		theme: Theme;
	} = $props();

	const area = $state({ width: 0, height: 0 });
	let view = $state<ReturnType<typeof View>>();

	function measure(this: { width: number; height: number }) {
		if (!this.width || !this.height) return;
		area.width = this.width;
		area.height = this.height;
		view?.refresh();
	}
</script>

<box flexGrow={1} flexBasis={0} minHeight={0} onSizeChange={measure}>
	{#if area.width && area.height}
		<View
			bind:this={view}
			spec={item.spec}
			signal={item.signal}
			answer={item.close}
			prompt={prompt_user}
			side={{ area, active, activate, open_panel }}
			{theme}
		/>
	{/if}
</box>
