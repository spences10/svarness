import { has_scheme } from '@svarness/view';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Where relative links in replies resolve from; set once at start.
let link_root = '';

export function set_link_root(root: string) {
	link_root = root;
}

// The URL a link opens: a relative or workspace path becomes an absolute file:// URL.
// An empty string for a link that goes nowhere.
export function link_href(href: string): string {
	if (!href) return '';

	if (has_scheme(href)) return href;

	if (!link_root || href.startsWith('#') || href.startsWith('//'))
		return '';

	const path = href.replace(/[?#].*$/, '');

	if (!path) return '';

	let decoded = path;

	try {
		decoded = decodeURIComponent(path);
	} catch {
		/* keep the raw path */
	}

	return pathToFileURL(resolve(link_root, decoded)).href;
}
