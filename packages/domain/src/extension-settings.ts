export type ExtensionToggle = {
	key: string;
	label: string;
	hint: string;
	value: string;
	tone?: 'muted' | 'success' | 'warning' | 'danger';
	toggle(): void | Promise<void>;
};

export type ExtensionSettingsGroup = {
	key: string;
	label: string;
	hint: string;
	empty: string;
	on_change?(key: string): void | Promise<void>;
	subscribe(
		publish: (
			rows: readonly ExtensionToggle[],
			report?: readonly string[],
		) => void,
	): () => void;
};

type SettingDetails = {
	key: string;
	group?: string;
	label: string;
	hint: string;
};

export type ExtensionSetting = SettingDetails & {
	options: readonly { value: string; label: string }[];
	default: string;
};

export type ExtensionInput<T extends string | number> =
	SettingDetails & {
		kind: T extends number ? 'number' : 'text';
		default: T;
		placeholder?: string;
		validate?: (value: T) => string | undefined;
	};
