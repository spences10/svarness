<script lang="ts">
	import { badge_styles, themes } from '@svarness/presentation';
	import { set_primitives } from '@svarness/ui';
	import Examples, {
		gallery_pages,
	} from '@svarness/ui/gallery.svelte';
	import { getRenderer } from 'opentui-svelte';
	import {
		provide_dimensions,
		reserve_pin_space,
		use_chat_width,
	} from './dimensions.ts';
	import { terminal_primitives } from './primitives/index.ts';

	const renderer = getRenderer();

	provide_dimensions();

	const available = use_chat_width();

	const { Box, Scroll, Text, on_key } = set_primitives(
		terminal_primitives(),
	);

	let page = $state(0);
	let palette = $state(0);
	let size = $state<number>();
	let badge = $state(0);
	const theme = $derived(themes[palette]);

	const width = $derived(
		Math.max(1, Math.min(available(), size ?? Infinity)),
	);

	reserve_pin_space(() => available() - width);

	on_key(({ name }) => {
		switch (name) {
			case 'left':
				page =
					(page + gallery_pages.length - 1) % gallery_pages.length;
				break;
			case 'right':
				page = (page + 1) % gallery_pages.length;
				break;
			case 't':
				palette = (palette + 1) % themes.length;
				break;
			case 'w':
				size = [44, 80, 120].find(
					(cols) => cols > (size ?? 0) && cols < available(),
				);
				break;
			case 'b':
				badge = (badge + 1) % badge_styles.length;
				break;
			case 'q':
			case 'escape':
				renderer.destroy();
				break;
			default:
				return;
		}

		return true;
	});
</script>

<Box height="100%" paddingX={1} backgroundColor={theme.background}>
	<Text
		bold
		fg={theme.accent}
		content={`Gallery · ${theme.name} · ${width} cols${size ? '' : ' (auto)'}`}
	/>
	<Box flexDirection="row" gap={1} flexShrink={0}>
		{#each gallery_pages as label, i (label)}
			<Text
				bold={i === page}
				fg={i === page ? theme.background : theme.muted}
				bg={i === page ? theme.accent : undefined}
				onclick={() => (page = i)}
				content={label}
			/>
		{/each}
	</Box>
	{#key page}
		<Scroll
			focused
			flexGrow={1}
			scrollbar={{ thumb: theme.muted, track: theme.surface }}
		>
			<Box {width} flexShrink={0} marginTop={1} gap={1}>
				<Examples
					page={gallery_pages[page]}
					{theme}
					{width}
					badge={badge_styles[badge].value}
				/>
			</Box>
		</Scroll>
	{/key}
	<Text
		fg={theme.muted}
		wrap
		content={`← → page · ↑ ↓ scroll · t theme · w width · b badges (${badge_styles[badge].label}) · q quit`}
	/>
</Box>
