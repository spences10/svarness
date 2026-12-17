import type { Conversation } from '@svarness/core';
import type { ObservabilityStore } from '@svarness/observability';
import type { AppServices } from '../services.ts';
import type { Questions } from '@svarness/ask-user';
import type { ModelAccess } from '@svarness/model';
import type { Theme } from '@svarness/presentation';
import type { SandboxSettingsText } from '@svarness/domain/extension-sandbox';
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
	workflow?: {
		access: ModelAccess;
		settings: Settings;
		chat?: Conversation;
		log?: ObservabilityStore;
		trace?: AppServices['trace'];
	};
	sandbox?: () => SandboxSettingsText;
	sandbox_prompt?: () => boolean;
	questions?: Questions;
	interactive?: boolean;
	trust?: ProjectTrust;
	extension_files?: readonly string[];
	add_themes?: (registered: readonly Theme[]) => void;
};
