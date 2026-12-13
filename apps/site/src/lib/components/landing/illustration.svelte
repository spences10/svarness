<!-- Three views of the same workspace: a live file, parallel worktrees and a branch. -->
<script lang="ts">
	let { subject }: { subject: 'watch' | 'parallel' | 'branch' } =
		$props();
</script>

<svg
	viewBox="0 0 320 112"
	fill="none"
	stroke-width="1.5"
	stroke-linejoin="round"
	stroke-linecap="round"
	aria-hidden="true"
>
	<defs>
		<pattern
			id="{subject}-grid"
			width="12"
			height="12"
			patternUnits="userSpaceOnUse"
		>
			<circle
				cx="4"
				cy="8"
				r="0.85"
				fill="var(--muted)"
				opacity="0.38"
			/>
		</pattern>
	</defs>
	<path fill="url(#{subject}-grid)" d="M0 0h320v112H0z" />
	{#if subject === 'watch'}
		<g stroke="var(--muted)" fill="var(--bg)">
			<rect x="42" y="14" width="144" height="84" rx="6" />
			<path d="M42 34h144" />
		</g>
		<path
			stroke="var(--muted)"
			stroke-width="3"
			d="M54 24h1m6 0h1m6 0h1M68 47h32m8 0h19m-51 12h38M68 82h7"
		/>
		<path
			stroke="var(--accent)"
			stroke-width="3"
			d="M55 59h3m17 12h26m8 0h16"
		/>
		<path stroke="var(--code)" d="M54 71h6m-3-3v6" />
		<rect
			x="148"
			y="26"
			width="130"
			height="60"
			rx="6"
			fill="var(--surface)"
			stroke="var(--link)"
		/>
		<circle cx="162" cy="39" r="3" fill="var(--code)" />
		<path stroke="var(--muted)" stroke-width="3" d="M173 39h30" />
		<path
			stroke="var(--link)"
			stroke-width="2"
			d="M159 65h12l6-6 7 7h13l7-14 8 23 6-12h12l8-9 8 11h20"
		/>
	{:else if subject === 'parallel'}
		<path
			stroke="var(--link)"
			d="M54 56h14c28 0 16-30 44-30h8m-52 30h52m-52 0c28 0 16 30 44 30h8"
		/>
		<path
			stroke="var(--muted)"
			stroke-dasharray="3 5"
			d="M192 26h16c28 0 16 30 44 30h14m-74 0h60m-60 30h16c28 0 16-30 44-30"
		/>
		<rect
			x="25"
			y="40"
			width="32"
			height="32"
			rx="6"
			stroke="var(--link)"
			fill="var(--bg)"
		/>
		<path
			stroke="var(--link)"
			stroke-width="2"
			d="m34 51 5 5-5 5m9 0h6"
		/>
		{#each ['link', 'accent', 'code'] as tone, i (tone)}
			<g transform="translate(120 {16 + 30 * i})">
				<rect
					width="76"
					height="20"
					rx="4"
					stroke="var(--{tone})"
					fill="var(--surface)"
				/>
				<path
					stroke="var(--{tone})"
					stroke-width="3"
					d="M10 10h1m8 0h{21 + 9 * i}"
				/>
			</g>
		{/each}
		<circle
			cx="278"
			cy="56"
			r="14"
			stroke="var(--code)"
			fill="var(--bg)"
		/>
		<path stroke="var(--code)" stroke-width="2" d="m272 56 4 4 8-8" />
	{:else}
		<path
			stroke="var(--muted)"
			stroke-dasharray="4 5"
			d="M16 76h288"
		/>
		<path stroke="var(--link)" stroke-width="2" d="M32 76h160" />
		<path
			stroke="var(--accent)"
			stroke-width="2"
			d="M88 76c40 0 16-46 56-46h132"
		/>
		{#each [32, 88, 144, 200, 256] as x (x)}
			<circle
				cx={x}
				cy="76"
				r="6"
				stroke={x < 200 ? 'var(--link)' : 'var(--muted)'}
				fill="var(--bg)"
			/>
		{/each}
		{#each [144, 200, 256] as x (x)}
			<circle
				cx={x}
				cy="30"
				r="6"
				stroke="var(--accent)"
				fill="var(--bg)"
			/>
		{/each}
		<circle
			cx="256"
			cy="30"
			r="13"
			stroke="var(--accent)"
			opacity="0.55"
		/>
		<path stroke="var(--code)" stroke-width="2" d="M282 24v12" />
	{/if}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		max-width: 25rem;
		margin-bottom: 1.25rem;
	}
</style>
