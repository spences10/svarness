import ts from 'typescript6';
import { is_runtime_builtin } from './externals.ts';
import type { ParsedSource } from './source.ts';

/**
 * An app holds renderer code, startup and host wiring; logic with no
 * renderer or host in it belongs in a package, where both apps share
 * it. A `.ts` or `.svelte.ts` file in an app that touches neither the
 * app's renderer nor its host is reported.
 *
 * Terminal: renderer is OpenTUI (`opentui-svelte`, `@opentui/*`); host
 * is Node and Bun (`node:*` or a built-in module, `bun:*`, and the
 * names `process` and `Bun`).
 *
 * Browser client: renderer is the DOM and the browser (a name of the
 * browser's global API, below); there is no host. Both apps: importing
 * a `.svelte` component is wiring, so it counts too.
 */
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
	`This ${app === 'terminal' ? 'terminal' : 'browser'} file touches no renderer or host code, so it is logic both apps could share. Move it to the package that owns it (packages/*) and import it; startup a file must hold goes in renderer_only_exempt with the reason.`;

/** Which app's scope a path is in, if it is a file this check reads. */
export function renderer_only_app(path: string) {
	const scope = app_scopes.find((entry) =>
		path.startsWith(entry.prefix),
	);

	if (
		!scope ||
		!path.endsWith('.ts') ||
		path.endsWith('.d.ts') ||
		path.startsWith(`${scope.prefix}primitives/`)
	)
		return undefined;

	return scope.app;
}

/** Names the file refers to as values or types, not as properties. */
function uses_global(node: ts.Node, globals: ReadonlySet<string>) {
	const parent = node.parent;

	return (
		ts.isIdentifier(node) &&
		globals.has(node.text) &&
		!(
			ts.isPropertyAccessExpression(parent) && parent.name === node
		) &&
		!(ts.isQualifiedName(parent) && parent.right === node) &&
		!(ts.isPropertyAssignment(parent) && parent.name === node) &&
		!(ts.isPropertySignature(parent) && parent.name === node)
	);
}

/** Whether a file imports or names anything of its app's renderer or host. */
export function touches_renderer(
	{ scripts, imports }: ParsedSource,
	app: string,
) {
	const scope = app_scopes.find((entry) => entry.app === app);

	if (!scope) return true;

	const imported = imports.some(
		({ specifier }) =>
			specifier.endsWith('.svelte') ||
			(app === 'terminal' &&
				(is_runtime_builtin(specifier) ||
					specifier.startsWith('bun:') ||
					scope.packages.some((name) => specifier.startsWith(name)))),
	);

	if (imported) return true;

	const globals = new Set(scope.globals);

	return scripts.some(({ nodes }) =>
		nodes.some((node) => uses_global(node, globals)),
	);
}
