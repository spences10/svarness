import {
	createAgentSession, createExtensionRuntime, SessionManager,
	type AgentSession, type ResourceLoader,
} from '@earendil-works/pi-coding-agent';

export type PiEvent =
	| { text: string }
	| { read: { id: string; path: string } }
	| { finished: { id: string; failed: boolean } };

export type LiveAgent = {
	label: string;
	prompt: (text: string, emit: (event: PiEvent) => void) => Promise<void>;
	dispose: () => void;
};

export async function create_read_session(cwd = process.cwd(), agent_dir?: string) {
	// Don't discover or run extension code (including tools) from either Pi or the project.
	const resources: ResourceLoader = {
		getExtensions: () => ({ extensions: [], errors: [], runtime: createExtensionRuntime() }),
		getSkills: () => ({ skills: [], diagnostics: [] }),
		getPrompts: () => ({ prompts: [], diagnostics: [] }),
		getThemes: () => ({ themes: [], diagnostics: [] }),
		getAgentsFiles: () => ({ agentsFiles: [] }),
		getSystemPrompt: () => 'You are a read-only coding assistant. Use read to inspect files requested by the user. You cannot run commands or change files.',
		getSystemPromptSource: () => undefined,
		getAppendSystemPrompt: () => [],
		getAppendSystemPromptSources: () => [],
		extendResources: () => {},
		reload: async () => {},
	};
	const { session } = await createAgentSession({
		cwd, agentDir: agent_dir, tools: ['read'], resourceLoader: resources,
		sessionManager: SessionManager.inMemory(cwd),
	});
	return session;
}

export function live_agent(session: AgentSession): LiveAgent {
	return {
		label: 'Pi · read only' + (session.model ? ' · ' + session.model.id : ''),
		dispose: () => session.dispose(),
		async prompt(text, emit) {
			let failure: string | undefined;
			const unsubscribe = session.subscribe(event => {
				if (event.type === 'message_update' && event.assistantMessageEvent.type === 'text_delta') {
					emit({ text: event.assistantMessageEvent.delta });
				} else if (event.type === 'tool_execution_start' && event.toolName === 'read') {
					emit({ read: { id: event.toolCallId, path: event.args.path } });
				} else if (event.type === 'tool_execution_end' && event.toolName === 'read') {
					emit({ finished: { id: event.toolCallId, failed: event.isError } });
				} else if (event.type === 'message_end' && event.message.role === 'assistant') {
					failure = event.message.stopReason === 'error'
						? event.message.errorMessage || 'Pi could not complete this turn.' : undefined;
				}
			});
			try {
				await session.prompt(text, { expandPromptTemplates: false });
				if (failure) throw new Error(failure);
			} finally {
				unsubscribe();
			}
		},
	};
}
