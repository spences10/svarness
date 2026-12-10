// What Docker Cloud keeps of the Sandbox sites list. Apart from the
// provider's code so the provider entry can check a list without
// loading it.

/**
 * A lowercase DNS name of two or more labels, such as `example.com`:
 * the form measured to be honoured. Wildcards, ports, schemes, paths,
 * IP addresses and CIDRs are refused, because they are not verified to
 * mean the same on Docker as on Daytona and a restriction must never be
 * sent wider than asked.
 */
const docker_site =
	/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

/** Host names are case-insensitive: trimmed, lowercased, each once. */
export const docker_sites = (sites: readonly string[]) => [
	...new Set(sites.map((site) => site.trim().toLowerCase())),
];

/** Why Docker Cloud cannot keep this list; undefined when it can. */
export function check_docker_sites(sites: readonly string[]) {
	const refused = docker_sites(sites).find(
		(site) => !docker_site.test(site),
	);

	return refused === undefined
		? undefined
		: `"${refused}" is not a host name such as example.com (no wildcard, port, scheme, path or IP address)`;
}

/** Each allowed host is exact: its subdomains are not allowed with it. */
export const docker_sites_note =
	'each site is exact: github.com does not allow api.github.com or codeload.github.com, so list every host a clone or install reaches';
