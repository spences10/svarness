import { default_auth_path } from '@svarness/model';
import {
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	renameSync,
	rmSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import type { PackageLaunch } from '../args.ts';
import { fetch_extension } from './npm.ts';
import {
	package_entries,
	package_folder,
	package_key,
	package_records,
	personal_home,
	project_home,
	read_installation,
	type InstalledExtension,
} from './package-store.ts';

// Neither a checked-in .svarness symlink nor an npm tree from another scope
// should redirect installs or removals into the personal package directory.
function storage(launch: PackageLaunch) {
	const home = launch.project
		? project_home(realpathSync(launch.cwd))
		: personal_home(default_auth_path());

	const folder = package_folder(home);

	for (const path of [home, folder]) {
		const info = lstatSync(path, { throwIfNoEntry: false });

		if (info && !info.isDirectory())
			throw new Error(`Expected a directory: ${path}`);
	}

	return folder;
}

function package_label({
	name,
	version,
	pinned,
}: InstalledExtension) {
	return `npm:${name}@${version}${pinned ? ' (pinned)' : ''}`;
}

// Publish one small record only after npm and all entry checks succeed.
async function install(
	folder: string,
	name: string,
	pin: string | undefined,
	fetch: typeof fetch_extension,
) {
	const key = package_key(name);
	const file = join(folder, `${key}.json`);

	const previous = existsSync(file)
		? read_installation(file)
		: undefined;

	mkdirSync(folder, { recursive: true, mode: 0o700 });
	const tree = mkdtempSync(join(folder, `${key}-`));
	let saved: InstalledExtension;

	try {
		await fetch(tree, name, pin);
		const { version } = package_entries(tree, name, pin);
		saved = {
			name,
			version,
			pinned: !!pin,
			directory: basename(tree),
		};
		const staged = join(tree, 'active.json');
		writeFileSync(staged, `${JSON.stringify(saved, null, 2)}\n`, {
			flag: 'wx',
			mode: 0o600,
		});
		renameSync(staged, file);
	} catch (error) {
		rmSync(tree, { recursive: true, force: true });
		throw error;
	}

	if (previous)
		rmSync(join(folder, previous.directory), {
			recursive: true,
			force: true,
		});

	return `Installed ${package_label(saved)}`;
}

export async function run_package_command(
	launch: PackageLaunch,
	fetch = fetch_extension,
) {
	const { action, name, version, project } = launch;
	const folder = storage(launch);
	const scope = project ? 'project' : 'personal';

	if (action === 'install' && name)
		return install(folder, name, version, fetch);

	const files = package_records(folder).filter(
		(file) => !name || basename(file) === `${package_key(name)}.json`,
	);

	if (!files.length) {
		if (name)
			throw new Error(`No ${scope} installation of npm:${name}.`);

		return `No ${scope} extension packages installed.`;
	}

	const lines: string[] = [];

	for (const file of files) {
		const saved = read_installation(file);

		if (action === 'remove') {
			unlinkSync(file);
			rmSync(join(folder, saved.directory), {
				recursive: true,
				force: true,
			});
			lines.push(`Removed ${package_label(saved)}`);
		} else if (action === 'list') lines.push(package_label(saved));
		else if (saved.pinned)
			lines.push(`Skipped ${package_label(saved)}`);
		else
			lines.push(await install(folder, saved.name, undefined, fetch));
	}

	return lines.join('\n');
}
