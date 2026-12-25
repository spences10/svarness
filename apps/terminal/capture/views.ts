import type { JsonValue } from '@svarness/domain';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ScriptedReply } from '../capture.ts';
import { frame_with } from '../src/test/frames.ts';
import { pond, satellite, sunset } from './pixels.ts';

export async function ci_timings({
	input,
	stream,
	hold,
	ui,
	cwd,
}: ScriptedReply) {
	const runs = [
		{ Catalog: 12, Cart: 20, Checkout: 28 },
		{ Catalog: 12, Cart: 20, Checkout: 88 },
	];

	await writeFile(join(cwd, 'ci.json'), JSON.stringify(runs));
	await stream('I compared each test suite in `ci.json`.\n\n');
	await hold(15);
	assert.ok(input.views);

	const result = await input.views.create(
		'CI comparison',
		`<Box gap={1}>
	<Text bold>All suites: {data.before}s → {data.after}s</Text>
	<Chart title="Latest run (seconds)" type="bar" rows={data.rows} />
	{#each data.rows as suite (suite.label)}
		{#if suite.value > suite.before}
			<Callout kind="warning" title={suite.label} text={suite.before + 's → ' + suite.value + 's (+' + (suite.value - suite.before) + 's)'} />
		{/if}
	{/each}
</Box>`,
		`const [prev, next] = JSON.parse(await tools.workspace.read({ path: 'ci.json' }));
const total = run => Object.values(run).reduce((a, b) => a + b, 0);
const rows = Object.entries(next).map(([label, value]) => ({label, value, before: prev[label]}));
return {before: total(prev), after: total(next), rows};`,
	);

	assert.ok(!result.is_error, result.text);
	await frame_with(ui, '28s → 88s');
	await hold(58);
	await stream('*Checkout* accounts for all 60 extra seconds. ');
	await hold(21);
	await stream('Catalog and Cart were unchanged.');
}

export async function suite_breakdown({
	input,
	ui,
	hold,
	stream,
	cwd,
}: ScriptedReply) {
	const samples = [
		{ label: 'Cart total', before: 11, value: 11 },
		{ label: 'Delivery', before: 9, value: 9 },
		{ label: 'Payment retry', before: 8, value: 68 },
	];

	await writeFile(
		join(cwd, 'checkout.json'),
		JSON.stringify(samples),
	);
	await stream('Here are the three checkout tests.\n\n');
	assert.ok(input.views);

	const result = await input.views.create(
		'Checkout timings',
		`<Box gap={1}>
		<Chart title="Previous (seconds)" type="bar" rows={data.prev} />
		<Chart title="Latest (seconds)" type="bar" rows={data.next} />
	</Box>`,
		`const next = JSON.parse(await tools.workspace.read({ path: 'checkout.json' }));
	return { prev: next.map(({label, before}) => ({label, value: before})), next };`,
	);

	assert.ok(!result.is_error, result.text);
	await frame_with(ui, 'Payment retry');
	await hold(54);
}

async function draw(
	{ input, ui }: ScriptedReply,
	name: string,
	template: string,
	data: JsonValue,
) {
	assert.ok(input.views);

	const result = await input.views.create(
		name,
		template,
		'return ' + JSON.stringify(data),
	);

	assert.ok(!result.is_error, result.text);
	await frame_with(ui, name);
}

async function landscape(
	reply: ScriptedReply,
	picture: typeof sunset,
) {
	await draw(
		reply,
		picture.name,
		`<Box gap={0}>
	{#each data as row, y (y)}
		<Text>{#each row as pixel, x (x)}<Span fg={pixel.fg} bg={pixel.bg}>▀</Span>{/each}</Text>
	{/each}
</Box>`,
		picture.rows,
	);
}

export async function pixel_art(reply: ScriptedReply) {
	await landscape(reply, sunset);
	await reply.hold(82);
	await draw(
		reply,
		'Night Train',
		`<Box gap={0}>
	<Text bold pre>{'TIME   DESTINATION     PL  STATUS'}</Text>
	{#each data as train (train[0])}
		<Text pre>{train[0]}  {train[1].padEnd(16)}{train[2]}  <Span fg={train[4]}>{train[3]}</Span></Text>
	{/each}
	<Text bold>04  Aurora Express</Text>
	<Progress value={42} max={48} label="Seats booked" />
</Box>`,
		[
			['21:04', 'Aurora Express', '04', 'Boarding', '#73faca'],
			['21:12', 'Lantern Bay', '02', 'On time', '#85cfff'],
			['21:28', 'Copper Falls', '07', '+8 min', '#ffd080'],
			['21:45', 'Juniper Hill', '01', 'On time', '#85cfff'],
			['22:02', 'East Harbour', '05', 'Cancelled', '#ff7171'],
			['22:19', 'Starlight Ltd', '03', 'On time', '#85cfff'],
		],
	);
	await reply.hold(94);

	const levels = [
		3, 5, 7, 8, 6, 4, 5, 3, 6, 7, 5, 4, 3, 2, 4, 5, 3, 2, 1,
	];

	const bands = [
		'#ff7a99',
		'#ffab94',
		'#ffe483',
		'#ffd790',
		'#8affcc',
		'#62e2d9',
		'#70bafa',
		'#b69cff',
	];

	await draw(
		reply,
		'Radio Aurora',
		`<Box gap={0}>
	<Text bold>98.6 FM  │  Night Drive · Stereo</Text>
	{#each data as row, y (y)}<Text pre fg={row.color}>{row.wave}</Text>{/each}
	<Text pre>{'32    125    500    1k    4k    16k Hz'}</Text>
	<Progress value={137} max={224} label="02:17 / 03:44" />
</Box>`,
		bands.map((color, i) => ({
			color,
			wave: levels
				.map((level) => (level >= bands.length - i ? '█' : ' '))
				.join(' '),
		})),
	);
	await reply.hold(88);
	await draw(
		reply,
		'Working Tree',
		`<Box gap={1}>
	<Text bold>main  │  31 files  <Span fg="#7cfcca">+546</Span> <Span fg="#ff7676">−337</Span></Text>
	<Chart title="Lines changed" type="bar" rows={data} />
	<Chart title="Commits (Mon to Sun)" type="sparkline" rows={[{label:'Mon',value:0},{label:'Tue',value:0},{label:'Wed',value:0},{label:'Thu',value:0},{label:'Fri',value:41},{label:'Sat',value:109},{label:'Sun',value:0}]} />
</Box>`,
		[
			{ label: 'packages/ui', value: 671 },
			{ label: 'apps/terminal', value: 183 },
			{ label: 'packages/views', value: 25 },
			{ label: 'root', value: 4 },
		],
	);
	await reply.hold(54);
}

export async function koi(reply: ScriptedReply) {
	await landscape(reply, pond);
	await reply.hold(52);
}

export async function orbit(reply: ScriptedReply) {
	await landscape(reply, satellite);
	await reply.stream('ALT 408 km  SPEED 7.67 km/s  │  T+00:17');
}
