/**
 * Terminal and browser-twin parity. The apps cannot import each other,
 * so the terminal test (parity.test.ts) hands the
 * lists it can read to these functions.
 */

/** A terminal extension: its id and whether it declares a `web.part`. */
export type TerminalExtension = { id: string; part: boolean };

/** Why the terminal extensions and the page halves do not match. */
export function extension_half_issues(
	terminal: readonly TerminalExtension[],
	page_ids: readonly string[],
): string[] {
	const issues: string[] = [];

	for (const { id, part } of terminal) {
		const has_page = page_ids.includes(id);

		if (part && !has_page)
			issues.push(
				`Extension "${id}" has a web part but no page half with id "${id}" in apps/web/src/client/extensions/.`,
			);

		if (!part && has_page)
			issues.push(
				`Extension "${id}" is terminal_only but has a page half.`,
			);
	}

	for (const id of page_ids)
		if (!terminal.some((e) => e.id === id))
			issues.push(
				`Page half "${id}" has no terminal extension with that id.`,
			);

	return issues;
}

/** What a core command declares: how the twin does it. */
export type TwinWay =
	| { action: string }
	| { route: string }
	| { terminal_only: string };

/**
 * Why core commands do not each declare a way the twin does them.
 * `actions` are the names in apps/web/src/wire/index.ts; `route_source` is the
 * text of the files that serve the page's routes.
 */
export function command_twin_issues(
	commands: readonly { id: string; web?: TwinWay }[],
	actions: readonly string[],
	route_source: string,
): string[] {
	const issues: string[] = [];

	for (const { id, web } of commands) {
		if (!web)
			issues.push(
				`/${id} declares neither a web way nor terminal_only.`,
			);
		else if ('action' in web) {
			if (!actions.includes(web.action))
				issues.push(
					`/${id} names web action "${web.action}", which does not exist.`,
				);
		} else if ('route' in web) {
			if (!route_source.includes(`'${web.route}'`))
				issues.push(
					`/${id} names route ${web.route}, which the page server does not serve.`,
				);
		} else if (!web.terminal_only.trim())
			issues.push(`/${id} is terminal_only without a reason.`);
	}

	return issues;
}
