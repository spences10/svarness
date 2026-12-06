/** Where the site and the project live. */
export const site = {
	url: 'https://svarness.com',
	/** The source, where links out of the docs lead. */
	repository: 'https://github.com/spences10/svarness',
	npm: 'https://www.npmjs.com/package/svarness',
	/** BCP 47 language of every page. */
	language: 'en-GB',
} as const;

/** The absolute URL of a path on the site, for canonical links and feeds. */
export const absolute_url = (path: string) =>
	path === '/' ? site.url : `${site.url}${path}`;
