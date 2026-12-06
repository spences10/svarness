import type { ModelAccess } from '@svarness/model';

// Providers, models and sign-ins from pi's model layer. Secrets never
// leave it: callers see provider ids, names and where a credential is from.
export type ModelServices = Pick<
	ModelAccess,
	| 'auth_path'
	| 'auth_error'
	| 'providers'
	| 'provider_name'
	| 'models'
	| 'model'
	| 'configured'
	| 'stored'
	| 'login'
	| 'logout'
>;

// Terminal actions; the view never opens the database or evaluates code itself.
import type { ImageAttachment } from '@svarness/core';

export type AppServices = {
	list_sessions(query?: string): readonly {
		id: string;
		title: string;
		updated: number;
		// Set for a branch: the session it was forked from, and the 0-based turn.
		parent_id: string | null;
		parent_turn: number | null;
	}[];
	// The session the conversation is in now.
	current_session(): string;
	// A conversation-only fork before turn `turn_index`: switches to a new
	// session holding the messages before it. Returns that turn's text and images as a draft.
	branch_session(turn_index: number): {
		draft: string;
		images: ImageAttachment[];
	};
	resume_session(id: string): void;
	new_session(): void;
	list_files(
		directory: string,
	): Promise<{ entries: string[]; omitted: boolean }>;
	run_code(code: string): Promise<string>;
	// A workspace file's text for the browser twin; the denylist applies.
	read_file(path: string): Promise<string>;
	// Starts the browser twin on first use and returns its private URL.
	web(): Promise<string>;
	// Desktop helpers; false when no opener/clipboard tool is available.
	open_url(url: string): Promise<boolean>;
	copy_text(text: string): Promise<boolean>;
	usage(scope: 'session' | 'workspace'): {
		totals: {
			turns: number;
			requests: number;
			tools: number;
			tool_errors: number;
			input_tokens: number;
			output_tokens: number;
			cache_read_tokens: number;
			cost_usd: number;
			duration_ms: number;
		};
		tools: {
			name: string;
			calls: number;
			errors: number;
			avg_ms: number;
		}[];
	};
};
