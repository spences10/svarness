import type { ExtensionTool } from '@svarness/domain/extension-api';
import { built_in_tool_names } from '@svarness/model';

type ToolSource = {
	names: readonly string[];
	read: () => readonly ExtensionTool[];
};

// Snapshot the offered name without losing rich results or a method's receiver.
const offered_tool = (tool: ExtensionTool): ExtensionTool => ({
	...tool,
	name: tool.name,
	run: tool.run.bind(tool),
});

const duplicate_tool = (name: string) =>
	new Error(`Tool name "${name}" is already taken.`);

// Reservations belong to a source even on turns when it offers no tools.
export class RegisteredTools {
	readonly #files: readonly { tools: RegisteredTools }[];
	#fixed: ExtensionTool[] = [];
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

	// Check on each update and again when an async setup publishes.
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

	update(tools: readonly ExtensionTool[], append = false) {
		const next = append ? [...this.#fixed] : [];

		for (const tool of tools) next.push(offered_tool(tool));
		this.check(next);
		this.#fixed = next;
	}

	reserve(names: readonly string[], read: ToolSource['read']) {
		const next = [...this.#sources, { names: [...names], read }];
		this.check(this.#fixed, next);
		this.#sources = next;
	}

	read(failed: (message: string) => void) {
		const tools = [...this.#fixed];

		for (const { names, read } of this.#sources) {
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
