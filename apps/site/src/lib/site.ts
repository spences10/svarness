export const site = {
	url: 'https://svarness.com',
	repository: 'https://github.com/spences10/svarness',
	npm: 'https://www.npmjs.com/package/svarness',
	language: 'en-GB',
} as const;

export const absolute_url = (path: string) =>
	path === '/' ? site.url : `${site.url}${path}`;
