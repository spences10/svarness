import type { Theme } from '@svarness/presentation';
import type { Questions } from '../questions.ts';
import type { ExtensionSettings } from '../settings/extension-settings.svelte.ts';
import type { ProjectTrust } from '../trust.ts';

export type LiveContext = {
	extensions?: ExtensionSettings;
	auth_path: string;
	session?: () => string | undefined;
	cwd: string;
	questions?: Questions;
	interactive?: boolean;
	trust?: ProjectTrust;
	extension_files?: readonly string[];
	add_themes?: (registered: readonly Theme[]) => void;
};
