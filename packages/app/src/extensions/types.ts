import type { Questions } from '@svarness/ask-user';
import type { ModelAccess } from '@svarness/model';
import type { Theme } from '@svarness/presentation';
import type { SandboxSettings } from '@svarness/sandbox';
import type { Choice } from '../commands/commands.ts';
import type { ExtensionSettings } from '../settings/extension-settings.svelte.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import type { ProjectTrust } from '../trust.ts';

export type ExtensionCommand = Choice & {
	takes_args?: boolean;
};

export type LiveContext = {
	extensions?: ExtensionSettings;
	auth_path: string;
	session?: () => string | undefined;
	cwd: string;
	workflow?: { access: ModelAccess; settings: Settings };
	sandbox?: () => SandboxSettings;
	sandbox_prompt?: () => boolean;
	questions?: Questions;
	ask_user?: () => boolean;
	trust?: ProjectTrust;
	extension_files?: readonly string[];
	add_themes?: (registered: readonly Theme[]) => void;
};
