import type {
	WorkspaceCopy,
	WorkspacePlace,
} from '@svarness/domain/harness-api';
import { createHash } from 'node:crypto';
import { basename, join, posix, relative } from 'node:path';
import { read_role } from '../role-file.ts';
import type { AgentContext } from './agent/context.ts';
import type { AgentSkill } from './agent/skills.ts';
import { within_folder } from './paths.ts';

export type MappedContext = {
	context: AgentContext;
	copies: WorkspaceCopy[];
};

const host_only = (context: AgentContext): Partial<AgentContext> => ({
	role_file: undefined,
	role: context.role_file ? read_role(context.role_file) : undefined,
	role_remote: !!context.role_file,
	extensions: undefined,
});

export function workspace_context(
	context: AgentContext,
	place: WorkspacePlace,
): MappedContext {
	const copies: WorkspaceCopy[] = [];
	const { user_folder } = place;
	const user = join(context.home, '.agents');

	const in_workspace = (relative_path: string) =>
		posix.join(place.root, relative_path);

	const arrived = (main: string) => place.copied?.has(main) ?? true;

	const shown = (path: string) =>
		within_folder(context.home, path)
			? join('~', relative(context.home, path))
			: path;

	const files = context.files.map((file) => {
		if (within_folder(place.repo, file.path))
			return {
				...file,
				path: in_workspace(relative(place.repo, file.path)),
			};

		const to = within_folder(user, file.path)
			? posix.join(user_folder, relative(user, file.path))
			: posix.join(
					user_folder,
					'parents',
					createHash('sha256')
						.update(file.path)
						.digest('hex')
						.slice(0, 12),
					basename(file.path),
				);

		copies.push({
			from: file.path,
			to,
			main: to,
			label: shown(file.path),
		});

		return { ...file, path: arrived(to) ? in_workspace(to) : '' };
	});

	const skills = context.skills.flatMap((skill): AgentSkill[] => {
		if (within_folder(place.repo, skill.filePath))
			return [
				{
					...skill,
					filePath: in_workspace(
						relative(place.repo, skill.filePath),
					),
					baseDir: in_workspace(relative(place.repo, skill.baseDir)),
				},
			];

		const folder = basename(skill.filePath) === 'SKILL.md';
		const dir = posix.join(user_folder, 'skills', skill.name);

		const main = posix.join(
			dir,
			folder ? 'SKILL.md' : basename(skill.filePath),
		);

		copies.push({
			from: folder ? skill.baseDir : skill.filePath,
			to: folder ? dir : main,
			main,
			label: skill.name,
			skill: true,
		});

		return arrived(main)
			? [
					{
						...skill,
						filePath: in_workspace(main),
						baseDir: in_workspace(dir),
					},
				]
			: [];
	});

	return {
		copies,
		context: {
			...context,
			files,
			skills,
			warnings: [],
			cwd: place.root,
			home: place.root,
			...host_only(context),
		},
	};
}
