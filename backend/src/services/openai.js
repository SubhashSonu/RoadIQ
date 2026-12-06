import OpenAI from 'openai';

let client;

/**
 * Returns the configured OpenAI-compatible client.
 *
 * Supported providers:
 * - Ollama: http://host.docker.internal:11434/v1
 * - OpenAI: https://api.openai.com/v1
 *
 * The OpenAI SDK is used for both providers because Ollama exposes a
 * compatible chat-completions and embeddings API.
 */
export function getAIConfig() {
  const provider = (process.env.AI_PROVIDER || 'ollama').toLowerCase();
  const defaults = {
    ollama: {
      baseURL: 'http://localhost:11434/v1',
      apiKey: 'ollama',
      chatModel: 'qwen3:4b',
      embeddingModel: 'nomic-embed-text',
    },
    openai: {
      baseURL: 'https://api.openai.com/v1',
      apiKey: '',
      chatModel: 'gpt-4o-mini',
      embeddingModel: 'text-embedding-3-small',
    },
  };

  const selected = defaults[provider];

  if (!selected) {
    throw new Error(
      `Unsupported AI_PROVIDER "${provider}". Use "ollama" or "openai".`,
    );
  }

  return {
    provider,
    baseURL: process.env.AI_BASE_URL || selected.baseURL,
    apiKey:
      process.env.AI_API_KEY || process.env.OPENAI_API_KEY || selected.apiKey,
    chatModel:
      process.env.AI_CHAT_MODEL ||
      process.env.OPENAI_MODEL ||
      selected.chatModel,
    embeddingModel:
      process.env.AI_EMBEDDING_MODEL ||
      process.env.OPENAI_EMBEDDING_MODEL ||
      selected.embeddingModel,
  };
}

export function ai() {
  if (!client) {
    const config = getAIConfig();

    if (config.provider === 'openai' && !config.apiKey) {
      throw new Error(
        'Set OPENAI_API_KEY or AI_API_KEY in backend/.env to use OpenAI.',
      );
    }

    client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      timeout: 120_000,
      maxRetries: 2,
    });
  }

  return client;
}

export async function embedText(text) {
  const config = getAIConfig();
  const response = await ai().embeddings.create({
    model: config.embeddingModel,
    input: String(text).slice(0, 8_000),
  });

  return response.data[0].embedding;
}

export function chatModel() {
  return getAIConfig().chatModel;
}

export function providerName() {
  return getAIConfig().provider;
}

export function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length) return 0;

  let dot = 0;
  let magnitudeA = 0;
  let magnitudeB = 0;

  for (let index = 0; index < a.length; index += 1) {
    dot += a[index] * b[index];
    magnitudeA += a[index] ** 2;
    magnitudeB += b[index] ** 2;
  }

  return dot / (Math.sqrt(magnitudeA) * Math.sqrt(magnitudeB) || 1);
}
