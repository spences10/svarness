// Keeps rendered pages in memory so they are only built once.
const pages = new Map();

export function save_page(name, html) {
	pages.set(name, html);
}

export function load_page(name) {
	return pages.get(name);
}
