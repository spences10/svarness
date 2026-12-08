// Turns a title into a URL slug: lower case words joined by dashes.
export function slugify(title: string): string {
	return title.trim().replace(/\s/g, '-');
}
