<script lang="ts">
	import { chrome_copy, product } from '#lib/messaging.ts';
	import { site } from '#lib/site.ts';
</script>

<footer class="footer">
	<p class="tagline">{product.name}: {product.tagline}</p>
	<ul>
		<li><a href={site.repository}>{chrome_copy.footer.source}</a></li>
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
</footer>

<style>
	.footer {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem 2rem;
		align-items: baseline;
		justify-content: space-between;
		/* On the page's column, as the header is. */
		padding: 2rem
			max(
				var(--gutter),
				calc((100% - var(--page-width)) / 2 + var(--gutter))
			);
		border-top: 1px solid
			color-mix(in srgb, var(--border) 40%, transparent);
		font-family: var(--font-mono);
		font-size: 0.875rem;
		color: var(--muted);
	}

	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.25rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	a {
		color: var(--muted);
	}

	a:hover {
		color: var(--text);
	}
</style>
