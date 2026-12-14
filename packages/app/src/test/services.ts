import type { AppServices } from '../services.ts';

export function test_services(
	overrides: Partial<AppServices> = {},
): AppServices {
	return {
		workspace: '/work',
		list_sessions: () => [],
		resume_session() {},
		new_session() {},
		current_session: () => 'current',
		session_title: () => undefined,
		rename_session: (title) => title.trim(),
		branch_session: () => ({ draft: '', images: [] }),
		async list_files() {
			return { entries: [], omitted: false };
		},
		async read_file() {
			return '';
		},
		open_url: async () => false,
		copy_text: async () => true,
		read_clipboard: async () => undefined,
		usage: () => ({
			totals: {
				turns: 0,
				requests: 0,
				tools: 0,
				tool_errors: 0,
				input_tokens: 0,
				output_tokens: 0,
				cache_read_tokens: 0,
				cost_usd: 0,
				duration_ms: 0,
			},
			tools: [],
		}),
		...overrides,
	};
}
