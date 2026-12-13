import { linked_path } from '@svarness/view';
import { safe_href } from '@svarness/views/runtime';

// Web and mail links as written, or the server's read-only file view.
export function link_href(
	href: string,
	kind?: 'path',
): string | undefined {
	const path = linked_path(href, kind);

	if (path) return '/file?path=' + encodeURIComponent(path);

	return safe_href(href, { mailto: true });
}
