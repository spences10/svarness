import { execFile, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
	ExtensionContext,
	ExtensionKeyEvent,
	ExtensionView,
	HarnessApi,
	ViewContext,
	ViewNode,
} from 'svarness';

type GitRunner = (args: readonly string[]) => Promise<string>;

type ChangedFile = {
	path: string;
	x: string;
	y: string;
	status: string;
};

type GitState = {
	api: HarnessApi;
	cwd: string;
	git: GitRunner;
	branch: string;
	branches: string[];
	files: ChangedFile[];
	selected: string | undefined;
	diff: string;
	loading: boolean;
	busy: boolean;
	error: string | undefined;
	draft: string;
	view: ViewContext | undefined;
	pane: 'files' | 'message';
	refresh_id: number;
};

function error_text(error: unknown) {
	return error instanceof Error ? error.message : String(error);
}

function git_command(api: HarnessApi, cwd: string): GitRunner {
	return (args) =>
		new Promise((resolve, reject) => {
			const child = execFile('git', [...args], {
				cwd,
				env: api.helpers.process_env({
					base: 'workspace',
					set: { GIT_TERMINAL_PROMPT: '0' },
				}),
				encoding: 'utf8',
				maxBuffer: 32 * 1024 * 1024,
			}, (error, stdout, stderr) => {
				if (error) {
					reject(new Error(String(stderr).trim() || error.message));
					return;
				}
				resolve(String(stdout));
			});
			child.on('error', reject);
		});
}

function git_input(api: HarnessApi, cwd: string, args: readonly string[], input: string) {
	return new Promise<void>((resolve, reject) => {
		const child = spawn('git', [...args], {
			cwd,
			env: api.helpers.process_env({
				base: 'workspace',
				set: { GIT_TERMINAL_PROMPT: '0' },
			}),
			stdio: ['pipe', 'ignore', 'pipe'],
		});
		let stderr = '';
		child.stderr.setEncoding('utf8');
		child.stderr.on('data', (chunk: string) => {
			stderr += chunk;
		});
		child.once('error', reject);
		child.once('close', (code) => {
			if (code === 0) resolve();
			else reject(new Error(stderr.trim() || `git exited with code ${code ?? 'unknown'}`));
		});
		child.stdin.end(input);
	});
}

function parse_status(output: string) {
	const tokens = output.split('\0');
	let branch = '';
	const files: ChangedFile[] = [];
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		if (!token) continue;
		if (token.startsWith('## ')) {
			branch = token.slice(3).split('...')[0] || '(detached)';
			continue;
		}
		if (token.length < 4 || token[2] !== ' ') continue;
		const x = token[0];
		const y = token[1];
		let path = token.slice(3);
		if (x === 'R' || x === 'C') path = tokens[++index] || path;
		files.push({ path, x, y, status: x + y });
	}
	return { branch: branch || '(no branch)', files };
}

function selected_file(state: GitState) {
	return state.files.find((file) => file.path === state.selected);
}

async function file_diff(git: GitRunner, cwd: string, file: ChangedFile | undefined) {
	if (!file) return '';
	const sections: string[] = [];
	const path_args = ['--', file.path];
	try {
		const staged = await git(['diff', '--no-ext-diff', '--binary', '--cached', ...path_args]);
		if (staged) sections.push('STAGED\n' + staged);
	} catch {
		// A missing index is normal in a new repository.
	}
	try {
		const unstaged = await git(['diff', '--no-ext-diff', '--binary', ...path_args]);
		if (unstaged) sections.push('UNSTAGED\n' + unstaged);
	} catch {
		// Git diff has no output for an absent path.
	}
	if (sections.length) return sections.join('\n');
	if (file.x === '?' && file.y === '?') {
		try {
			const bytes = await readFile(join(cwd, file.path));
			if (bytes.includes(0)) return `UNTRACKED BINARY\n${file.path}\nBinary file (${bytes.length} bytes)`;
			const text = bytes.toString('utf8');
			return `UNTRACKED\n${file.path}\n${text.split('\n').map((line) => '+' + line).join('\n')}`;
		} catch (error) {
			return `Unable to read ${file.path}: ${error_text(error)}`;
		}
	}
	try {
		const head = await git(['diff', '--no-ext-diff', '--binary', 'HEAD', ...path_args]);
		return head || 'No diff available.';
	} catch (error) {
		return `Unable to load diff: ${error_text(error)}`;
	}
}

function short_status(file: ChangedFile) {
	return `${file.status} ${file.path}`;
}

function file_button(state: GitState, file: ChangedFile, index: number): ViewNode {
	return {
		type: 'button',
		id: `file:${file.path}`,
		label: short_status(file),
		selected: state.selected === file.path,
		on_press: () => {
			state.selected = file.path;
			state.pane = 'files';
			void refresh_data(state);
		},
	};
}

function render_view(state: GitState, context: ViewContext): ViewNode {
	const left: ViewNode = {
		type: 'column',
		id: 'files-pane',
		width: context.width < 90 ? '100%' : '35%',
		grow: context.width < 90 ? undefined : 0,
		gap: 1,
		border: ['right'],
		padding: 1,
		children: [
			{ type: 'text', content: `Branch: ${state.branch}`, bold: true },
			...(state.branches.length
				? [{ type: 'text', content: 'Local branches', tone: 'muted' as const }, ...state.branches.map((branch) => ({
					type: 'text' as const,
					content: `${branch === state.branch ? '●' : ' '} ${branch}`,
					bold: branch === state.branch,
				}))]
				: []),
			{ type: 'divider' },
			{ type: 'text', content: 'Changed files', tone: 'muted' },
			...(state.files.length
				? state.files.map((file, index) => file_button(state, file, index))
				: [{ type: 'text', content: state.loading ? 'Loading…' : 'No changed files.', tone: 'muted' as const }]),
		],
	};
	const right: ViewNode = {
		type: 'column',
		id: 'detail-pane',
		grow: 1,
		gap: 1,
		padding: 1,
		children: [
			{ type: 'text', content: selected_file(state)?.path || 'File diff', bold: true },
			{ type: 'scroll', id: 'diff', grow: 1, children: [{ type: 'code', content: state.diff || (state.loading ? 'Loading…' : 'Select a changed file.'), language: 'diff' }] },
			{
				type: 'composer',
				id: 'message',
				title: 'Commit message',
				placeholder: 'Commit staged changes',
				value: state.draft,
				submit_key: 'ctrl+enter',
				on_input(text) {
					state.draft = text;
				},
				on_submit() {
					void commit(state);
				},
			},
			...(state.error ? [{ type: 'text' as const, content: `Error: ${state.error}`, tone: 'danger' as const }] : []),
			{ type: 'text', content: 'Tab/Shift+Tab panes   ↑↓ select   Space stage   Ctrl+Enter commit   Esc close', tone: 'muted' },
		],
	};
	if (context.width < 90)
		return { type: 'column', gap: 1, height: '100%', children: [left, right] };
	return { type: 'row', gap: 1, height: '100%', children: [left, right] };
}

async function refresh_data(state: GitState) {
	const context = state.view;
	if (!context || context.signal.aborted) return;
	const id = ++state.refresh_id;
	state.loading = true;
	state.error = undefined;
	context.refresh();
	try {
		const status = parse_status(await state.git(['status', '--short', '--branch', '-z']));
		const branches = (await state.git(['for-each-ref', '--format=%(refname:short)', 'refs/heads']))
			.split('\n').map((branch) => branch.trim()).filter(Boolean);
		if (id !== state.refresh_id || context.signal.aborted) return;
		state.branch = status.branch;
		state.branches = branches;
		state.files = status.files;
		if (!state.files.some((file) => file.path === state.selected)) state.selected = state.files[0]?.path;
		state.diff = await file_diff(state.git, state.cwd, selected_file(state));
		if (id !== state.refresh_id || context.signal.aborted) return;
		state.loading = false;
	} catch (error) {
		if (id !== state.refresh_id || context.signal.aborted) return;
		state.loading = false;
		state.error = error_text(error);
		state.diff = '';
	}
	context.refresh();
}

async function stage(state: GitState) {
	const file = selected_file(state);
	if (!file || state.busy) return;
	state.busy = true;
	state.error = undefined;
	state.view?.refresh();
	try {
		await state.git(['add', '--', file.path]);
		await refresh_data(state);
	} catch (error) {
		state.error = error_text(error);
		state.view?.refresh();
	} finally {
		state.busy = false;
	}
}

async function commit(state: GitState) {
	if (state.busy || !state.draft.trim()) {
		if (!state.draft.trim()) state.error = 'Enter a commit message.';
		state.view?.refresh();
		return;
	}
	state.busy = true;
	state.error = undefined;
	state.view?.refresh();
	try {
		await git_input(state.api, state.cwd, ['commit', '--file=-'], state.draft);
		state.draft = '';
		await refresh_data(state);
	} catch (error) {
		state.error = error_text(error);
		state.view?.refresh();
	} finally {
		state.busy = false;
		state.view?.refresh();
	}
}

function key_handler(state: GitState, key: ExtensionKeyEvent, view: ViewContext) {
	if (key.kind !== 'press' && key.kind !== 'repeat') return false;
	const files = state.files;
	if (key.name === 'tab') {
		state.pane = state.pane === 'files' ? 'message' : 'files';
		view.focus(state.pane === 'files' ? (files[0] ? `file:${files[0].path}` : 'message') : 'message');
		return true;
	}
	if (key.name === 'up' || key.name === 'down') {
		if (state.pane !== 'files' || !files.length) return false;
		const current = Math.max(0, files.findIndex((file) => file.path === state.selected));
		const next = (current + (key.name === 'down' ? 1 : -1) + files.length) % files.length;
		state.selected = files[next].path;
		view.focus(`file:${files[next].path}`);
		void refresh_data(state);
		return true;
	}
	if (key.name === 'space' && state.pane === 'files') {
		void stage(state);
		return true;
	}
	if (key.ctrl && (key.name === 'enter' || key.name === 'return')) {
		void commit(state);
		return true;
	}
	return false;
}

function open_git(api: HarnessApi, ctx: ExtensionContext) {
	if (!ctx.ui.view) return 'Git needs an interactive terminal view.';
	const state: GitState = {
		api,
		cwd: api.cwd,
		git: git_command(api, api.cwd),
		branch: '(loading)',
		branches: [],
		files: [],
		selected: undefined,
		diff: '',
		loading: true,
		busy: false,
		error: undefined,
		draft: '',
		view: undefined,
		pane: 'message',
		refresh_id: 0,
	};
	const view: ExtensionView = {
		title: 'Git',
		frame: false,
		get tab_title() { return state.selected ? `Git · ${state.selected}` : 'Git'; },
		mount(context) {
			state.view = context;
			context.focus('message');
			void refresh_data(state);
			return () => { state.view = undefined; };
		},
		render(context) { return render_view(state, context); },
		on_key(key, context) { return key_handler(state, key, context); },
	};
	return ctx.ui.view(view, ctx.signal);
}

export default function register(api: HarnessApi) {
	api.register_command({
		name: 'git',
		description: 'Review, stage and commit Git changes',
		run: (_args, ctx) => api.interactive ? open_git(api, ctx) : 'Git needs an interactive terminal',
	});
}
