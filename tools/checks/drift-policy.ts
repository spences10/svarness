/**
 * Deliberate exceptions to the drift checks (drift.ts), each with its
 * reason. Debt waiting to be fixed is recorded in drift-baseline.json
 * instead; nothing here is a copy to merge.
 */

/**
 * Browser-twin components whose buttons need not name a key
 * (buttons.ts), each with why no key can stand for them.
 */
export const button_key_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [];

/** Text both apps write by coincidence (shared-text.ts), with why. */
export const shared_text_exempt: readonly {
	readonly text: string;
	readonly reason: string;
}[] = [];

/**
 * Names declared in more than one package, or exported from more than
 * one file, that are different things (declarations.ts). Each entry
 * covers the files listed; the same name declared anywhere else is
 * reported again.
 */
export const declaration_exempt: readonly {
	readonly name: string;
	readonly paths: readonly string[];
	readonly reason: string;
}[] = [
	{
		name: 'Conversation',
		paths: [
			'apps/reels/src/stage/conversation.ts',
			'packages/core/src/conversation.svelte.ts',
		],
		reason:
			"the reels stage's scripted snapshot source, standing in for core's conversation state",
	},
	{
		name: 'Validation',
		paths: [
			'packages/directives/src/validate.ts',
			'packages/views/src/validate.ts',
		],
		reason:
			"two validators' results: directive arguments, and view templates",
	},
	{
		name: 'ask_user',
		paths: [
			'apps/terminal/src/extensions/ask-user/index.ts',
			'apps/web/src/client/extensions/ask-user/index.ts',
		],
		reason:
			"an extension's terminal half and page half, each named for the extension (docs/extensions.md)",
	},
	{
		name: 'talk',
		paths: [
			'apps/terminal/src/extensions/talk/index.ts',
			'apps/web/src/client/extensions/talk/index.ts',
		],
		reason:
			"an extension's terminal half and page half, each named for the extension (docs/extensions.md)",
	},
	{
		name: 'scene',
		paths: [
			'apps/reels/src/scenes/components/scene.ts',
			'apps/reels/src/scenes/queue/scene.ts',
			'apps/reels/src/scenes/review/scene.ts',
			'apps/reels/src/scenes/shell/scene.ts',
			'apps/reels/src/scenes/showreel/scene.ts',
			'apps/reels/src/scenes/skills/scene.ts',
			'apps/reels/src/scenes/thinking/scene.ts',
			'apps/reels/src/scenes/widgets/scene.ts',
		],
		reason: "each reel's folder exports its script as `scene`",
	},
	{
		name: 'scenes',
		paths: ['apps/reels/serve.ts', 'apps/reels/src/scenes/index.ts'],
		reason: "the dev server's reel names, and the scripts themselves",
	},
	{
		name: 'aliases',
		paths: [
			'apps/terminal/src/watch-completion.ts',
			'packages/view/src/highlight.ts',
		],
		reason: 'widget source aliases, and code-fence language aliases',
	},
	{
		name: 'args_schema',
		paths: [
			'packages/ask-user/src/tool.ts',
			'packages/model/src/recall-tool.ts',
		],
		reason: "each tool's own arguments",
	},
	{
		name: 'event_schema',
		paths: [
			'packages/ask-user/src/socket.ts',
			'packages/talk/src/socket.ts',
		],
		reason: "each socket's own events",
	},
	{
		name: 'frame_schema',
		paths: [
			'packages/lsp/src/protocol.ts',
			'packages/talk/src/socket.ts',
		],
		reason: "each protocol's own frames",
	},
	{
		name: 'message_schema',
		paths: [
			'packages/lsp/src/protocol.ts',
			'packages/talk/src/providers/deepgram.ts',
		],
		reason: "each protocol's own messages",
	},
	{
		name: 'blank',
		paths: [
			'packages/markdown/src/policy.ts',
			'packages/views/src/validate.ts',
		],
		reason: 'blank markdown children, and blank template text nodes',
	},
	{
		name: 'capture',
		paths: [
			'apps/web/src/client/extensions/talk/mic.ts',
			'packages/local/src/widgets.ts',
		],
		reason: "microphone capture, and a command's output",
	},
	{
		name: 'check_member',
		paths: [
			'packages/views/src/validate.ts',
			'tools/checks/naming.ts',
		],
		reason: 'view-template validation, and the naming check',
	},
	{
		name: 'check_node',
		paths: [
			'packages/views/src/validate.ts',
			'tools/checks/naming.ts',
		],
		reason: 'view-template validation, and the naming check',
	},
	{
		name: 'docs',
		paths: [
			'apps/site/src/lib/server/docs.ts',
			'apps/terminal/build.ts',
		],
		reason: "the site's doc links, and the build's docs folder",
	},
	{
		name: 'documents',
		paths: [
			'apps/site/src/lib/docs/documents.ts',
			'packages/lsp/src/fake-server.ts',
		],
		reason: "the site's doc pages, and a fake server's open files",
	},
	{
		name: 'empty',
		paths: [
			'apps/reels/src/stage/conversation.ts',
			'packages/talk/src/store.ts',
		],
		reason: 'an empty reel snapshot, and an empty talk settings file',
	},
	{
		name: 'expand',
		paths: [
			'apps/terminal/src/attachments.ts',
			'packages/local/src/destructive/shell-words.ts',
		],
		reason: 'expanding an attached path, and a shell invocation',
	},
	{
		name: 'fail',
		paths: ['apps/web/src/routes.ts', 'packages/lsp/src/session.ts'],
		reason:
			'an HTTP error response, and a failed language-server use',
	},
	{
		name: 'json',
		paths: [
			'apps/web/src/server.svelte.ts',
			'packages/ask-user/src/socket.ts',
		],
		reason: 'a JSON HTTP response, and a JSON-parsing schema',
	},
	{
		name: 'language_of',
		paths: [
			'packages/lsp/src/servers.ts',
			'packages/view/src/highlight.ts',
		],
		reason:
			"a file's language server, and a code fence's highlight language",
	},
	{
		name: 'line',
		paths: [
			'packages/ask-user/src/tool.ts',
			'packages/directives/src/prompt.ts',
		],
		reason: 'a one-line string schema, and a directive prompt line',
	},
	{
		name: 'Manifest',
		paths: ['apps/terminal/pack.ts', 'tools/checks/boundaries.ts'],
		reason: 'the parts of package.json each script reads',
	},
	{
		name: 'max_text',
		paths: [
			'apps/web/src/wire.ts',
			'packages/ask-user/src/questions.ts',
		],
		reason: "the wire's text limit, and an answer's length limit",
	},
	{
		name: 'out',
		paths: ['apps/reels/build.ts', 'scripts/make-logo.ts'],
		reason: "each script's own output folder",
	},
	{
		name: 'plain',
		paths: [
			'apps/web/src/extension-routes.ts',
			'packages/local/src/command-policy.ts',
		],
		reason:
			'a text/plain content type, and a plain shell word pattern',
	},
	{
		name: 'run',
		paths: ['apps/terminal/src/system.ts', 'scripts/make-logo.ts'],
		reason: 'running a command, and a run of logo text',
	},
	{
		name: 'run_change',
		paths: [
			'packages/core/src/change-run.ts',
			'packages/model/src/workspace-tools.ts',
		],
		reason:
			'core applies a change; the model layer turns the tool call into one',
	},
	{
		name: 'run_command',
		paths: [
			'apps/terminal/src/commands.ts',
			'packages/core/src/command-run.ts',
		],
		reason: 'a slash command, and a shell command the model runs',
	},
	{
		name: 'shell',
		paths: [
			'apps/terminal/src/demo/shell.ts',
			'packages/local/src/shell.ts',
		],
		reason: "the demo tour's shell step, and the shell binary to run",
	},
	{
		name: 'source_files',
		paths: [
			'apps/site/src/lib/server/docs.ts',
			'tools/checks/files.ts',
		],
		reason: "the site's doc sources, and the checks' file walk",
	},
	{
		name: 'tests',
		paths: [
			'apps/site/src/routes/+page.server.ts',
			'tools/checks/size.ts',
		],
		reason: "the landing page's test counts, and a test-file pattern",
	},
	{
		name: 'theme',
		paths: [
			'apps/reels/src/stage/main.ts',
			'apps/site/src/lib/server/og/render.ts',
		],
		reason: 'the theme each page renders with',
	},
	{
		name: 'unwrap',
		paths: [
			'packages/local/src/destructive/shell-words.ts',
			'tools/checks/ternaries.ts',
		],
		reason:
			'unwrapping a shell wrapper command, and a parenthesised node',
	},
	{
		name: 'usage',
		paths: [
			'apps/terminal/src/args.ts',
			'apps/terminal/src/demo/talk.ts',
		],
		reason: 'the command-line usage text, and a demo tour step',
	},
	{
		name: 'view_script',
		paths: [
			'apps/web/src/views.ts',
			'packages/views/src/validate.ts',
		],
		reason:
			"a compiled view's script, and a template's script prelude",
	},
	{
		name: 'neon_afterglow',
		paths: [
			'apps/site/src/lib/server/og/render.ts',
			'packages/view/src/neon-afterglow.ts',
		],
		reason:
			'the theme, and the og renderer looking it up by name from @svarness/view',
	},
	{
		name: 'pink',
		paths: [
			'apps/site/src/lib/server/og/render.ts',
			'packages/view/src/neon-afterglow.ts',
		],
		reason: 'the og renderer reads its colours from the theme',
	},
	{
		name: 'cyan',
		paths: [
			'apps/site/src/lib/server/og/render.ts',
			'packages/view/src/neon-afterglow.ts',
		],
		reason: 'the og renderer reads its colours from the theme',
	},
	{
		name: 'lime',
		paths: [
			'apps/site/src/lib/server/og/render.ts',
			'packages/view/src/neon-afterglow.ts',
		],
		reason: 'the og renderer reads its colours from the theme',
	},
];
