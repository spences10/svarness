<script lang="ts">
	import { chrome_copy, product } from '#lib/messaging.ts';
	import { site } from '#lib/site.ts';
	import { resolve } from '$app/paths';
</script>

<footer class="border-t font-mono text-sm text-muted-foreground">
	<div
		class="mx-auto flex max-w-page flex-wrap items-baseline justify-between gap-x-8 gap-y-4 px-gutter py-8"
	>
		<p>{product.name}: {product.tagline}</p>
		<ul
			class="flex flex-wrap gap-x-5 gap-y-2 [&_a]:text-inherit [&_a:hover]:text-foreground"
		>
			<li><a href={resolve('/about')}>About</a></li>
			<li>
				<a href={resolve('/security')}>{chrome_copy.security}</a>
			</li>
			<li>
				<a href={resolve('/extensions')}>{chrome_copy.extensions}</a>
			</li>
			<li>
				<a href={resolve('/changelog')}>{chrome_copy.changelog}</a>
			</li>
			<li>
				<a href={site.repository}>{chrome_copy.footer.source}</a>
			</li>
			<li><a href={site.npm}>{chrome_copy.npm}</a></li>
			<li>
				<a href={`${site.repository}/releases`}>
					{chrome_copy.footer.releases}
				</a>
			</li>
			<li>
				<a href={`${site.repository}/blob/main/LICENSE`}>
					{chrome_copy.footer.licence}
				</a>
			</li>
		</ul>
	</div>
</footer>
