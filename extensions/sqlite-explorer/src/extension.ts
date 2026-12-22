import type { HarnessApi } from 'svarness';
import { create_sqlite_view } from './view.ts';

function path_argument(args: string): string | undefined {
	const value = args.trim();
	if (!value) return;
	if (
		(value.startsWith('"') && value.endsWith('"')) ||
		(value.startsWith("'") && value.endsWith("'"))
	)
		return value.slice(1, -1);
	return value;
}

export default function register_sqlite_explorer(api: HarnessApi) {
	api.register_command({
		name: 'sqlite',
		description: 'Open a local SQLite database explorer',
		takes_args: true,
		async run(args, ctx) {
			if (!ctx.ui.view)
				return 'SQLite Explorer needs an interactive terminal view.';
			await ctx.ui.view(
				create_sqlite_view(ctx.cwd, path_argument(args), ctx),
				ctx.signal,
			);
		},
	});
}

export { create_sqlite_view } from './view.ts';
export {
	database_candidates,
	database_paths,
	display_value,
	table_query,
} from './sqlite.ts';
