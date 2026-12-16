import type { ReplyInput } from '@svarness/domain';
import type { create_workspace_tools } from '@svarness/local';
import type { StepKey } from './tour.ts';

export type Say = (text: string) => Promise<void>;

export type Tools = Awaited<
	ReturnType<typeof create_workspace_tools>
>;

export type StepContext = {
	input: ReplyInput;
	tools: Tools;
	has_git: boolean;
	say: Say;
	think: (text: string, pause?: number) => Promise<void>;
	run: (
		name: string,
		fn: () => Promise<string>,
		args?: Record<string, string>,
	) => Promise<string>;
	head: () => Promise<void>;
	next: () => string;
	num: (key: StepKey) => number;
	unavailable: (what: string) => Promise<void>;
};

export type Step = (ctx: StepContext) => Promise<void>;
