<script lang="ts">
	// Test-only: a command notice drawn with the page's primitives, as the app does.
	import { set_primitives } from '@svarness/ui';
	import NoticeBox from '@svarness/ui/notice-box.svelte';
	import {
		css_code_colors,
		type NoticeContent,
	} from '@svarness/view';
	import { web_primitives } from '../primitives/index.ts';

	let { notice }: { notice: NoticeContent } = $props();

	set_primitives(web_primitives());
</script>

<NoticeBox {notice} theme={css_code_colors} />
