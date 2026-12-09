// Files dragged over the page: the browser must never navigate to them.
const has_files = (event: DragEvent) =>
	event.dataTransfer?.types.includes('Files') ?? false;

export class FileDrop {
	dropping = $state(false);
	#depth = 0;
	#on_files: (files: File[]) => void;

	constructor(on_files: (files: File[]) => void) {
		this.#on_files = on_files;
	}

	over = (event: DragEvent) => {
		if (!has_files(event)) return;
		event.preventDefault();

		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
	};

	enter = (event: DragEvent) => {
		if (!has_files(event)) return;
		event.preventDefault();
		this.#depth++;
		this.dropping = true;
	};

	leave = (event: DragEvent) => {
		if (!has_files(event)) return;
		this.#depth = Math.max(0, this.#depth - 1);

		if (!this.#depth) this.dropping = false;
	};

	reset = () => {
		this.#depth = 0;
		this.dropping = false;
	};

	drop = (event: DragEvent) => {
		if (!has_files(event)) return;
		event.preventDefault();
		this.reset();
		this.#on_files([...(event.dataTransfer?.files ?? [])]);
	};
}
