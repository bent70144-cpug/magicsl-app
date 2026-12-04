// Mastra agents — the AI worker layer of the app.
//
// All LLM traffic goes through the `jsonAgent`: a Mastra Agent whose model is
// the Vercel AI SDK provider wrapping the ZAI gateway. Mastra owns agent
// orchestration (instructions, run tracking); the Vercel AI SDK owns model
// transport. `maxRetries: 0` is deliberate — the app's own retry policy
// (src/lib/llm.ts chatJSON) owns every retry decision, including the
// hard-stop semantics for exhausted daily quotas.

import { Agent } from '@mastra/core/agent';
import { loadZaiConfig, zaiProvider, ZAI_MODEL } from './provider';

export const JSON_SYSTEM_PROMPT =
  'You are a precise document-generation engine. You always respond with valid JSON only — no markdown fences, no commentary, no text before or after the JSON.';

const agentCache = new Map<string, Agent>();

type AgentModelParam = ConstructorParameters<typeof Agent>[0]['model'];

/**
 * The shared JSON engine agent, resolved lazily against the CURRENT gateway
 * config (tests swap configs via process.chdir, so the cache is keyed by the
 * resolved baseUrl — see provider.ts).
 */
export async function jsonAgent(): Promise<Agent> {
  const cfg = await loadZaiConfig();
  const key = `${cfg.baseUrl}|${ZAI_MODEL}`;
  let agent = agentCache.get(key);
  if (!agent) {
    const model = zaiProvider(cfg.baseUrl, cfg.apiKey)(ZAI_MODEL);
    agent = new Agent({
      id: 'json-engine',
      name: 'json-engine',
      instructions: JSON_SYSTEM_PROMPT,
      // Type-level cast only: the app resolves @ai-sdk/provider 4.0.40 while
      // @mastra/core vendors 4.0.38 type stubs — the model objects are
      // structurally compatible at runtime (verified against the live
      // gateway), but not nominally assignable across the two definitions.
      model: model as unknown as AgentModelParam,
      maxRetries: 0, // the app's retry policy in chatJSON owns retries
    });
    agentCache.set(key, agent);
  }
  return agent;
}
