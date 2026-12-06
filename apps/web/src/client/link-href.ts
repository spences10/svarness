import { safe_href } from '@svarness/views/runtime';

// Where a link in a reply goes: web and mail links as written, a relative or workspace
// path to the server's read-only file view, anything else nowhere.
export function link_href(href: string): string | undefined {
	const safe = safe_href(href, { mailto: true });

	if (safe) return safe;

	if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href)) return undefined;

	if (href.startsWith('#') || href.startsWith('//')) return undefined;

	const path = href.replace(/[?#].*$/, '');

	return path ? '/file?path=' + encodeURIComponent(path) : undefined;
}
