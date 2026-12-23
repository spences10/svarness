import type { ExtraTool, ExtraToolImage } from './extra-tools.js';

export type TraceSubcall = (
	name: string,
) => ((failed: boolean) => void) | undefined;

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
		trace?: TraceSubcall,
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
