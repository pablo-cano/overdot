import manifest from '../../package.json' with { type: 'json' };

export const version = manifest.version;
if (!/^\d+\.\d+\.\d+$/u.test(version)) throw Error('Invalid package version');
