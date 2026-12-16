import type { ExtraTool } from './extra-tools.ts';

export type TraceSubcall = (
	name: string,
) => ((failed: boolean) => void) | undefined;

export type WorkspaceTools = {
	read: (path: string, signal: AbortSignal) => Promise<string>;
	list: (path: string, signal: AbortSignal) => Promise<string>;
	codemode: (
		code: string,
		signal: AbortSignal,
		tools?: readonly ExtraTool[],
		trace?: TraceSubcall,
	) => Promise<string>;
	images?: () => ImagePolicy;
};

export type ImagePolicy = { block: boolean; resize: boolean };
