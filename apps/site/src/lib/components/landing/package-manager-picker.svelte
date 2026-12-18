<script lang="ts">
	import { landing_copy, launchers } from '#lib/messaging.ts';
	import {
		choose_package_manager,
		package_manager,
	} from '#lib/package-manager.svelte.ts';
	import SelectionPicker from '../selection-picker.svelte';
</script>

<SelectionPicker
	name="package-manager"
	legend={landing_copy.manager_label}
	options={launchers}
	value={package_manager.current}
	choose={choose_package_manager}
/>
