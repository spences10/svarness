import pkg from '../package.json' with { type: 'json' };

// The published package's version, shown on the splash.
export const version: string = pkg.version;
