<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import { landing_copy as copy } from '#lib/messaging.ts';
	import Icon from '../icon.svelte';
	import InstallLine from './install-line.svelte';
	import PackageManagerPicker from './package-manager-picker.svelte';

	let { node }: { node: string } = $props();
</script>

<div class="launcher">
	<div class="bar">
		<span><Icon name="terminal" size={21} /> Run locally</span>
		<PackageManagerPicker />
	</div>
	<div class="choice">
		<h2>{copy.demo}</h2>
		<p>{copy.demo_note}</p>
		<InstallLine args="--demo" />
	</div>
	<div class="choice">
		<h2>{copy.run}</h2>
		<p>{copy.run_note}</p>
		<InstallLine />
	</div>
	<div class="requirement">
		Requires <a href={doc_path('getting-started')}
			>Node.js {node} or later</a
		>
	</div>
</div>

<style>
	.launcher {
		--inset: clamp(1rem, 2vw, 1.75rem);
		position: relative;
		border: 1px solid
			color-mix(in srgb, var(--border) 65%, transparent);
		border-radius: 1.25rem;
		background: color-mix(in srgb, var(--surface) 40%, var(--bg));
		box-shadow:
			0 0.6rem 0 -0.2rem var(--bg),
			0 0.6rem 0 -0.14rem var(--hairline);
	}
	.launcher::before {
		content: '';
		position: absolute;
		inset: -3rem max(-2rem, -3vw);
		background: radial-gradient(var(--border) 0.9px, transparent 1px)
			center / 14px 14px;
		mask-image: linear-gradient(
			transparent,
			black 18%,
			black 82%,
			transparent
		);
		opacity: 0.5;
		z-index: -1;
	}
	.bar,
	.bar span {
		display: flex;
		align-items: center;
		gap: 0.625rem;
	}
	.bar {
		justify-content: space-between;
		flex-wrap: wrap;
		padding: 0.75rem var(--inset);
		border-bottom: 1px solid var(--hairline);
		font: 600 0.875rem var(--font-mono);
	}
	.bar :global(svg) {
		color: var(--link);
	}
	.choice {
		padding: 1.35rem var(--inset) 0;
	}
	h2 {
		font-size: 1.125rem;
		line-height: 1.3;
	}
	p {
		color: var(--secondary);
		margin: 0.25rem 0 0.625rem;
	}
	.requirement {
		font: 0.8125rem/1.5 var(--font-mono);
		padding: 1.25rem var(--inset);
		color: var(--secondary);
	}
	.requirement a {
		color: inherit;
	}
	.requirement a:hover {
		color: var(--link);
	}
	@media (max-width: 30rem) {
		.launcher {
			--inset: 0.875rem;
		}
		.launcher::before {
			display: none;
		}
		.bar {
			font-size: 0.8125rem;
		}
		.choice {
			padding-top: 1.125rem;
		}
		p {
			font-size: 0.9375rem;
		}
		.requirement {
			padding-block: 1rem;
		}
	}
	@media (max-width: 22rem) {
		.bar :global(svg) {
			display: none;
		}
	}
</style>
