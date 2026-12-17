const docker_site =
	/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

export const docker_sites = (sites: readonly string[]) => [
	...new Set(sites.map((site) => site.trim().toLowerCase())),
];

export function check_docker_sites(sites: readonly string[]) {
	const refused = docker_sites(sites).find(
		(site) => !docker_site.test(site),
	);

	return refused === undefined
		? undefined
		: `"${refused}" is not a host name such as example.com (no wildcard, port, scheme, path or IP address)`;
}

export const docker_sites_note =
	'each site is exact: github.com does not allow api.github.com or codeload.github.com, so list every host a clone or install reaches';
