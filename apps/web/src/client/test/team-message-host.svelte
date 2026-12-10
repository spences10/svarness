<script lang="ts">
	// Test-only: a team message drawn with a Box that clicks itself.
	import type { CommandRun } from '@svarness/core';
	import { set_primitives } from '@svarness/ui';
	import TeamMessage from '@svarness/ui/team-message.svelte';
	import UserText from '@svarness/ui/user-text.svelte';
	import {
		css_code_colors,
		parse_team_message,
	} from '@svarness/view';
	import { web_primitives } from '../primitives/index.ts';
	import ClickBox from './click-box.svelte';

	let { text, commands }: { text: string; commands: CommandRun[] } =
		$props();

	// svelte-ignore state_referenced_locally
	const message = parse_team_message(text)!;

	set_primitives({ ...web_primitives(), Box: ClickBox });
</script>

<TeamMessage {message} {commands} theme={css_code_colors}>
	{#snippet body(shown)}
		<UserText text={shown} theme={css_code_colors} open={false} />
	{/snippet}
</TeamMessage>
