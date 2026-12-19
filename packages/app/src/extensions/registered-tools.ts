import type {
	ExtensionTool,
	ExtensionToolDescriptor,
} from '@svarness/domain/harness-api';
import { built_in_tool_names, checked_tool } from '@svarness/model';

type ToolSource = {
	names: readonly string[];
	read: () => readonly ExtensionTool[];
};

const offered_tool = (tool: ExtensionTool): ExtensionTool =>
	checked_tool({
		...tool,
		name: tool.name,
		run: tool.run.bind(tool),
	});

// Commands can target any file's replay binding, not just the typed client's.
const replays = new WeakMap<ExtensionTool, { advice: string }>();

export const is_replay = (tool: ExtensionTool) => replays.has(tool);

const duplicate_tool = (name: string) =>
	new Error(`Tool name "${name}" is already taken.`);

export class RegisteredTools {
	readonly #files: readonly { tools: RegisteredTools }[];
	#fixed: ExtensionTool[] = [];
	readonly #descriptors = new WeakMap<
		ExtensionToolDescriptor,
		ExtensionTool
	>();
	#sources: ToolSource[] = [];

	constructor(files: readonly { tools: RegisteredTools }[]) {
		this.#files = files;
	}

	#names(fixed = this.#fixed, sources = this.#sources) {
		return [
			...fixed.map((tool) => tool.name),
			...sources.flatMap((source) => source.names),
		];
	}

	check(fixed = this.#fixed, sources = this.#sources) {
		const taken = new Set(built_in_tool_names);

		for (const { tools } of this.#files)
			if (tools !== this)
				for (const name of tools.#names()) taken.add(name);

		for (const name of this.#names(fixed, sources)) {
			if (taken.has(name)) throw duplicate_tool(name);
			taken.add(name);
		}
	}

	get empty() {
		return !this.#fixed.length && !this.#sources.length;
	}

	bind_replay(
		tool: ExtensionToolDescriptor,
		advice: string,
		run: ExtensionTool['run'],
	) {
		const descriptor = Object.freeze({ ...tool, inherit: false });
		const bound = { ...structuredClone(descriptor), run };
		this.#descriptors.set(descriptor, bound);
		replays.set(bound, { advice });

		return descriptor;
	}

	get workflows() {
		for (const bound of this.#fixed) {
			const binding = replays.get(bound);

			if (binding) return { bound, tools: this.#fixed, ...binding };
		}
	}

	update(
		tools: readonly (ExtensionTool | ExtensionToolDescriptor)[],
		append = false,
	) {
		const next = append ? [...this.#fixed] : [];

		for (const tool of tools) {
			if (!tool)
				throw new Error(
					'Missing tool descriptor. Update the extension and run /reload.',
				);

			const entry = tool.run
				? offered_tool(tool)
				: this.#descriptors.get(tool);

			if (!entry) throw new Error('Unknown tool descriptor.');
			next.push(entry);
		}

		this.check(next);
		this.#fixed = next;
	}

	reserve(names: readonly string[], read: ToolSource['read']) {
		const next = [...this.#sources, { names: [...names], read }];
		this.check(this.#fixed, next);
		this.#sources = next;
	}

	read(failed: (message: string) => void, requested?: string) {
		const tools = [...this.#fixed];

		for (const { names, read } of this.#sources) {
			if (requested !== undefined && !names.includes(requested))
				continue;

			try {
				const seen = new Set<string>();
				const offered: ExtensionTool[] = [];

				for (const tool of read()) {
					const snapshot = offered_tool(tool);
					const { name } = snapshot;

					if (!names.includes(name))
						throw new Error(`Tool name "${name}" was not reserved.`);

					if (seen.has(name)) throw duplicate_tool(name);
					seen.add(name);
					offered.push(snapshot);
				}

				tools.push(...offered);
			} catch (error) {
				failed(String(error));
			}
		}

		return tools;
	}
}
