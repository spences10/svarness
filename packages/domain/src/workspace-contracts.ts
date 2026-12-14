import type { ExtraTool } from './extra-tools.ts';

// Only metadata crosses this boundary: one start and a completion per call.
export type TraceSubcall = (
	name: string,
) => ((failed: boolean) => void) | undefined;

export type WorkspaceTools = {
	read: (path: string, signal: AbortSignal) => Promise<string>;
	list: (path: string, signal: AbortSignal) => Promise<string>;
	// `tools`: extension tools the script may call besides read and list.
	codemode: (
		code: string,
		signal: AbortSignal,
		tools?: readonly ExtraTool[],
		trace?: TraceSubcall,
	) => Promise<string>;
	// What happens to images before a request: all left out, or any over
	// 2000 by 2000 pixels shrunk. Read at each request. Absent: sent as
	// they are.
	images?: () => ImagePolicy;
};

export type ImagePolicy = { block: boolean; resize: boolean };
