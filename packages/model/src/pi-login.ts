import { hasApi, type Context } from "@earendil-works/pi-ai";
import { ModelRuntime, SettingsManager } from "@earendil-works/pi-coding-agent";

// Use Pi's model transport and refresh logic, not its agent loop or tools.
export async function request_with_pi(context: Context, signal: AbortSignal) {
	const runtime = await ModelRuntime.create({
		modelsPath: null,
		refreshOnCreate: false,
		signal,
	});
	const provider = "openai-codex";
	const credentials = await runtime.listCredentials({ signal });
	if (
		!credentials.some((c) => c.providerId === provider && c.type === "oauth")
	) {
		throw new Error(
			"No OpenAI Codex login found in Pi. Use /login in Pi or set OPENAI_API_KEY for direct API access.",
		);
	}
	const settings = SettingsManager.create(process.cwd());
	const id =
		process.env.OPENAI_MODEL ??
		(settings.getDefaultProvider() === provider
			? settings.getDefaultModel()
			: undefined) ??
		"gpt-6.2-sol";
	const model = runtime.getModel(provider, id);
	if (!model || !hasApi(model, "openai-codex-responses"))
		throw new Error("Choose a supported OpenAI Codex model.");
	try {
		return await runtime.complete(model, context, {
			signal,
			toolChoice: "required",
		});
	} catch {
		signal.throwIfAborted();
		throw new Error(
			"OpenAI Codex request failed. Check your Pi login, connection and model access.",
		);
	} finally {
		await runtime.settleCredentialWrites();
	}
}
