// Test preload: keep compiled views, databases and other state out of the
// real ~/.local/state/svarness.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.XDG_STATE_HOME = mkdtempSync(
	join(tmpdir(), 'svarness-test-state-'),
);
