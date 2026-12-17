import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { HostClipboardService } from 'opentui-svelte/core';
import { vi } from 'vite-plus/test';

export const host_clipboard = {
	maxWriteBytes: Infinity,
	read: vi
		.fn<HostClipboardService['read']>()
		.mockResolvedValue({ status: 'empty' }),
	writeText: vi
		.fn<HostClipboardService['writeText']>()
		.mockResolvedValue({ status: 'unsupported' }),
	clear: vi.fn<HostClipboardService['clear']>(),
	dispose: vi.fn<HostClipboardService['dispose']>(),
};

vi.mock(import('opentui-svelte/core'), async (original) => ({
	...(await original()),
	createHostClipboard: () => host_clipboard,
}));

process.env.XDG_STATE_HOME = mkdtempSync(
	join(tmpdir(), 'svarness-test-state-'),
);

process.env.XDG_CONFIG_HOME = mkdtempSync(
	join(tmpdir(), 'svarness-test-config-'),
);
