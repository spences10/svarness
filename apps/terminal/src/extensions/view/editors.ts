import type {
	ExtensionComposer,
	ExtensionKeyEvent,
} from '@svarness/domain/harness-api';
import type { MentionSource } from '@svarness/presentation';
import { createContext } from 'svelte';
import type { MountedExtensions } from '../index.ts';

export const [editor_host, provide_editor_host] = createContext<{
	readonly cwd: string;
	readonly files?: MentionSource;
	mounted: MountedExtensions;
}>();

export type ViewEditor = {
	draft(signal: AbortSignal): ExtensionComposer | undefined;
	key(event: ExtensionKeyEvent): boolean | 'picker';
	file_picker(): boolean;
};

export const [view_editors, provide_view_editors] = createContext<{
	signal: AbortSignal;
	fields: Map<string, ViewEditor>;
}>();
