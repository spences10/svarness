import type { ExtraTool, ExtraToolImage } from './extra-tools.js';

/**
 * Numbers from one script run: the same measures @svarness/codemode returns,
 * carried here so a trace can keep them without importing that package.
 */
export type ScriptMetrics = {
	queueMs: number;
	startupMs: number;
	elapsedMs: number;
	toolMs: number;
	calls: number;
	failures: number;
	inputBytes: number;
	outputBytes: number;
	reused: boolean;
};

export type TraceSubcall = (
	name: string,
) => ((failed: boolean) => void) | undefined;

/**
 * One script's trace, which reports that run's metrics once it finishes. The
 * call stays a plain function so callers that only trace nested calls ignore it.
 */
export type ScriptTrace = TraceSubcall & {
	metrics?(metrics: ScriptMetrics): void;
};

export type ReadOptions = { offset?: number; limit?: number };

export type FilePreview = string | ExtraToolImage;

export type DetectImage = (bytes: Uint8Array) => string | undefined;

export type WorkspaceTools = {
	read: (
		path: string,
		signal: AbortSignal,
		options?: ReadOptions,
	) => Promise<string>;
	read_text?: (path: string, signal: AbortSignal) => Promise<string>;
	read_image?: (
		path: string,
		signal: AbortSignal,
		detect: DetectImage,
	) => Promise<ExtraToolImage | undefined>;
	list: (
		path: string,
		signal: AbortSignal,
		options?: Pick<ReadOptions, 'limit'>,
	) => Promise<string>;
	codemode: (
		code: string,
		signal: AbortSignal,
		tools?: readonly ExtraTool[],
		trace?: ScriptTrace,
	) => Promise<string>;
	images?: () => ImagePolicy;
};

export type ImagePolicy = { block: boolean; resize: boolean };

export type WorkspaceWriter = {
	resolve(
		path: string,
		signal: AbortSignal,
	): Promise<{ path: string }>;
	snapshot(path: string, signal: AbortSignal): Promise<string | null>;
	write(
		path: string,
		before: string | null,
		after: string,
		signal: AbortSignal,
	): Promise<'applied' | 'stale'>;
	remove(
		path: string,
		expected: string,
		signal: AbortSignal,
	): Promise<'applied' | 'stale'>;
};

export type ViewRunner = {
	run(script: string, signal: AbortSignal): Promise<unknown>;
};
