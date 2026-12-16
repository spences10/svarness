import ts from 'typescript6';
import { is_runtime_builtin } from './externals.ts';
import { collect_imports } from './source.ts';

const app_scopes = [
	{
		app: 'terminal',
		prefix: 'apps/terminal/src/',
		packages: ['opentui-svelte', '@opentui/'],
		globals: ['process', 'Bun'],
	},
	{
		app: 'web',
		prefix: 'apps/web/src/client/',
		packages: [],
		globals: [
			'window',
			'document',
			'navigator',
			'location',
			'history',
			'localStorage',
			'sessionStorage',
			'indexedDB',
			'fetch',
			'WebSocket',
			'EventSource',
			'Worker',
			'BroadcastChannel',
			'matchMedia',
			'requestAnimationFrame',
			'cancelAnimationFrame',
			'customElements',
			'MutationObserver',
			'ResizeObserver',
			'IntersectionObserver',
			'AudioContext',
			'MediaRecorder',
			'SpeechRecognition',
			'webkitSpeechRecognition',
			'FileReader',
			'FormData',
			'DataTransfer',
			'DOMParser',
			'Image',
			'Element',
			'Node',
			'HTMLElement',
			'HTMLInputElement',
			'HTMLTextAreaElement',
			'HTMLDivElement',
			'HTMLButtonElement',
			'HTMLImageElement',
			'KeyboardEvent',
			'MouseEvent',
			'ClipboardEvent',
			'DragEvent',
			'Event',
			'CustomEvent',
			'ShadowRoot',
		],
	},
] as const;

export const renderer_only_message = (app: string) =>
	`This ${app === 'terminal' ? 'terminal' : 'browser'} file uses no renderer or host code. Move the logic to its owning package and import it. For startup code that must stay here, list the file in renderer_only_exempt with the reason.`;

export function renderer_only_app(path: string) {
	const scope = app_scopes.find((entry) =>
		path.startsWith(entry.prefix),
	);

	if (
		!scope ||
		!path.endsWith('.ts') ||
		path.endsWith('.d.ts') ||
		path.startsWith('apps/terminal/src/primitives/')
	)
		return undefined;

	return scope.app;
}

function used_names(parsed: ts.SourceFile) {
	const names = new Set<string>();

	const visit = (node: ts.Node) => {
		const parent = node.parent;

		if (
			ts.isIdentifier(node) &&
			!(
				ts.isPropertyAccessExpression(parent) && parent.name === node
			) &&
			!(ts.isQualifiedName(parent) && parent.right === node) &&
			!(ts.isPropertyAssignment(parent) && parent.name === node) &&
			!(ts.isPropertySignature(parent) && parent.name === node)
		)
			names.add(node.text);

		ts.forEachChild(node, visit);
	};

	visit(parsed);

	return names;
}

export function touches_renderer(
	file: string,
	source: string,
	app: string,
) {
	const scope = app_scopes.find((entry) => entry.app === app);

	if (!scope) return true;

	const imports = collect_imports(file, source).map(
		(entry) => entry.specifier,
	);

	const imported = imports.some(
		(specifier) =>
			specifier.endsWith('.svelte') ||
			(app === 'terminal' &&
				(is_runtime_builtin(specifier) ||
					scope.packages.some((name) => specifier.startsWith(name)))),
	);

	if (imported) return true;

	const names = used_names(
		ts.createSourceFile(
			file,
			source,
			ts.ScriptTarget.Latest,
			true,
			ts.ScriptKind.TS,
		),
	);

	return scope.globals.some((name) => names.has(name));
}
