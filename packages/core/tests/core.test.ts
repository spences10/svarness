import { expect, mock, test } from 'bun:test';
import type {
	CheckResult,
	Model,
	Proposal,
	State,
} from '../src/contracts';
import { createHarness } from '../src/harness';

const path = 'notes/chosen.txt';
const instruction = 'Update the greeting';
const proposal: Proposal = {
	path,
	before: 'hello\n',
	after: 'hi\n',
	summary: 'Shorter greeting',
};
const result: CheckResult = {
	command: 'bun test',
	exitCode: 0,
	output: '1 pass\n',
};

function fixture() {
	const read = mock(async (_path: string) => proposal.before);
	const propose = mock<Model['propose']>(async () => ({
		after: proposal.after,
		summary: proposal.summary,
	}));
	const apply = mock(
		async (_proposal: Proposal): Promise<'applied' | 'stale'> =>
			'applied',
	);
	const check = mock(async (_signal?: AbortSignal) => result);
	const harness = createHarness({ propose }, { read, apply, check });
	return { harness, read, propose, apply, check };
}

test('review uses the selected target and read snapshot; approval applies then checks', async () => {
	const { harness, read, propose, apply, check } = fixture();
	const phases: State['phase'][] = [];
	const unsubscribe = harness.subscribe((state) =>
		phases.push(state.phase),
	);
	// Extra model-controlled fields cannot redirect the proposal or supply its baseline.
	const untrusted = {
		...proposal,
		before: 'model baseline',
		path: 'other.txt',
	};
	propose.mockResolvedValueOnce(untrusted);
	await harness.start(path, instruction);
	expect(read).toHaveBeenCalledWith(path);
	expect(propose).toHaveBeenCalledWith(
		{ path, before: proposal.before, instruction },
		expect.any(AbortSignal),
	);
	expect(harness.getState()).toEqual({ phase: 'review', proposal });
	expect(apply).not.toHaveBeenCalled();
	expect(check).not.toHaveBeenCalled();

	await harness.approve();
	expect(apply).toHaveBeenCalledWith(proposal);
	expect(check).toHaveBeenCalledTimes(1);
	expect(phases).toEqual([
		'idle',
		'planning',
		'review',
		'applying',
		'checking',
		'checked',
	]);
	expect(harness.getState()).toEqual({
		phase: 'checked',
		proposal,
		result,
	});
	unsubscribe();
	await harness.start(path, instruction);
	expect(phases.at(-1)).toBe('checked');
	expect(harness.getState().phase).toBe('review');
});

test('declining cannot apply or check, even if another decision follows', async () => {
	const { harness, apply, check } = fixture();
	await harness.start(path, instruction);
	harness.decline();
	harness.decline();
	await harness.approve();
	expect(harness.getState()).toEqual({ phase: 'declined', proposal });
	expect(apply).not.toHaveBeenCalled();
	expect(check).not.toHaveBeenCalled();
});

test('stale workspace snapshot cannot trigger checks', async () => {
	const { harness, apply, check } = fixture();
	apply.mockResolvedValueOnce('stale');
	await harness.start(path, instruction);
	await harness.approve();
	expect(apply).toHaveBeenCalledWith(proposal);
	expect(harness.getState()).toEqual({ phase: 'stale', proposal });
	expect(check).not.toHaveBeenCalled();
});

test('duplicate starts and decisions do not launch extra work', async () => {
	const { harness, read, propose, apply, check } = fixture();
	const pending = Promise.withResolvers<'applied'>();
	apply.mockReturnValueOnce(pending.promise);
	const first = harness.start(path, instruction);
	await harness.start('duplicate', 'planning');
	await first;
	await harness.start('duplicate', 'review');
	const approval = harness.approve();
	await harness.approve('duplicate');
	harness.decline();
	await harness.start('duplicate', 'applying');
	expect(harness.getState().phase).toBe('applying');
	expect(check).not.toHaveBeenCalled();
	pending.resolve('applied');
	await approval;
	await harness.approve();
	expect(
		[read, propose, apply, check].map((fn) => fn.mock.calls.length),
	).toEqual([1, 1, 1, 1]);
});

for (const after of ['corrected by hand\n', '']) {
	test(`approval uses exact human replacement ${JSON.stringify(after)}`, async () => {
		const { harness, apply } = fixture();
		await harness.start(path, instruction);
		await harness.approve(after);
		const corrected = { ...proposal, after };
		expect(apply).toHaveBeenCalledWith(corrected);
		expect(harness.getState()).toEqual({
			phase: 'checked',
			proposal: corrected,
			result,
		});
	});
}

for (const stage of ['read', 'propose', 'apply', 'check'] as const) {
	test(`${stage} failure preserves the error and whether the edit was applied`, async () => {
		const f = fixture();
		f[stage].mockRejectedValueOnce(new Error(`failed to ${stage}`));
		await f.harness.start(path, instruction);
		await f.harness.approve();
		expect(f.harness.getState()).toEqual({
			phase: 'error',
			message: `failed to ${stage}`,
			applied: stage === 'check',
		});
		expect(f.check).toHaveBeenCalledTimes(stage === 'check' ? 1 : 0);
		if (stage === 'read' || stage === 'propose')
			expect(f.apply).not.toHaveBeenCalled();
	});
}

test('failed check exit status and output survive unchanged', async () => {
	const { harness, check } = fixture();
	const failed = {
		command: 'bun test',
		exitCode: 1,
		output: 'expected 42, got 7\n',
	};
	check.mockResolvedValueOnce(failed);
	await harness.start(path, instruction);
	await harness.approve();
	expect(harness.getState()).toEqual({
		phase: 'checked',
		proposal,
		result: failed,
	});
});

test('disposal aborts the model and ignores a late proposal', async () => {
	const { harness, propose, apply } = fixture();
	const entered = Promise.withResolvers<AbortSignal>();
	const draft = Promise.withResolvers<Proposal>();
	propose.mockImplementationOnce((_input, signal) => {
		entered.resolve(signal);
		return draft.promise;
	});
	const notify = mock((_state: State) => {});
	harness.subscribe(notify);
	const planning = harness.start(path, instruction);
	const signal = await entered.promise;
	harness.dispose();
	expect(signal.aborted).toBe(true);
	draft.resolve(proposal);
	await planning;
	await harness.approve();
	expect(harness.getState().phase).toBe('planning');
	expect(notify).toHaveBeenCalledTimes(2);
	expect(apply).not.toHaveBeenCalled();
});

test('disposal aborts an active check and ignores its late rejection', async () => {
	const { harness, check } = fixture();
	const entered = Promise.withResolvers<AbortSignal | undefined>();
	const pending = Promise.withResolvers<CheckResult>();
	check.mockImplementationOnce((signal) => {
		entered.resolve(signal);
		return pending.promise;
	});
	await harness.start(path, instruction);
	const approval = harness.approve();
	const signal = await entered.promise;
	expect(signal?.aborted).toBe(false);
	harness.dispose();
	expect(signal?.aborted).toBe(true);
	pending.reject(new Error('cancelled'));
	await approval;
	expect(harness.getState().phase).toBe('checking');
});

test('disposal during apply does not start checks when the write finishes', async () => {
	const { harness, apply, check } = fixture();
	const pending = Promise.withResolvers<'applied'>();
	apply.mockReturnValueOnce(pending.promise);
	await harness.start(path, instruction);
	const approval = harness.approve();
	harness.dispose();
	pending.resolve('applied');
	await approval;
	expect(check).not.toHaveBeenCalled();
});
