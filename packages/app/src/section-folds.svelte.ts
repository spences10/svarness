// Which sections of the settings panel's first screen are folded
// (settings/sections.ts). Kept for the run, so the panel opens as left.
export class SectionFolds {
	#ids = $state<string[]>([]);

	has(id: string) {
		return this.#ids.includes(id);
	}

	set(id: string, folded: boolean) {
		this.#ids = this.#ids.filter((f) => f !== id);

		if (folded) this.#ids.push(id);
	}
}
