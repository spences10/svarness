// Test preload: keep compiled views, databases and other state out of the
// real ~/.local/state/svarness.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.XDG_STATE_HOME = mkdtempSync(
	join(tmpdir(), 'svarness-test-state-'),
);

// And credentials out of the real ~/.config/svarness.
process.env.XDG_CONFIG_HOME = mkdtempSync(
	join(tmpdir(), 'svarness-test-config-'),
);
