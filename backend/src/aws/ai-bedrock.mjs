import { AnthropicBedrockMantle } from '@anthropic-ai/bedrock-sdk';
import { SYNDROMES } from '../core/medicines.mjs';

const GROUPS = SYNDROMES.map(s => `${s.id} (${s.label}: ${s.hint})`).join('; ');

function textOf(message) {
  if (!message || message.stop_reason === 'refusal') return '';
  return (message.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
}

export function createBedrockAi({
  region = process.env.BEDROCK_REGION || process.env.AWS_REGION,
  model = process.env.BEDROCK_MODEL_ID || 'anthropic.claude-opus-5-5'
} = {}) {
  let client = null;

  async function ask(system, user, maxTokens) {
    if (!client) client = new AnthropicBedrockMantle({ awsRegion: region, timeout: 12_000, maxRetries: 0 });
    const message = await client.messages.create({
      model,
      max_tokens: maxTokens,
      output_config: { effort: 'low' },
      system,
      messages: [{ role: 'user', content: user }]
    });
    return textOf(message);
  }

  return {
    async classifyUnknown(lines) {
      const system =
        'You read lines of text from Indian pharmacy (chemist) bills. For each line that names a medicine, ' +
        'identify it and sort it into exactly one symptom group, or "other" if it fits none. ' +
        `Symptom groups: ${GROUPS}. ` +
        'Ignore shop names, addresses, totals, dates, GST lines and any person\'s name; never repeat a person\'s name. ' +
        'Reply with only a JSON array, no prose: [{"line": "<the bill line>", "generic": "<generic medicine name>", "syndrome": "<group id or other>"}]. ' +
        'Reply [] if no line names a medicine.';
      const text = await ask(system, JSON.stringify(lines), 4000);
      const start = text.indexOf('['), end = text.lastIndexOf(']');
      if (start < 0 || end <= start) return [];
      const parsed = JSON.parse(text.slice(start, end + 1));
      return Array.isArray(parsed) ? parsed.slice(0, 60) : [];
    },

    async advise(ctx) {
      const system =
        'You are an epidemiologist supporting ward health officers of the Brihanmumbai Municipal Corporation. ' +
        'You receive an early-warning signal computed from chemist sales (not confirmed cases). ' +
        'Write a short advisory in plain English, under 110 words: one or two sentences on what the signal suggests ' +
        'and how sure we can be, then 3 concrete first actions for the ward team, each on its own line starting with "• ". ' +
        'No headings, no markdown other than the bullets, no invented numbers beyond those given.';
      return ask(system, JSON.stringify(ctx), 4000);
    }
  };
}
