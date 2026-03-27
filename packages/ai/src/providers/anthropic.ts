import Anthropic from '@anthropic-ai/sdk';
import type {
  AIProvider,
  AIMessage,
  AIProviderOptions,
  AIResponse,
  AIStreamChunk,
} from './types.js';

const DEFAULT_MODEL = 'claude-sonnet-4-6-20250514';
const DEFAULT_MAX_TOKENS = 4096;

export class AnthropicProvider implements AIProvider {
  readonly id = 'anthropic';
  private client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  async send(
    messages: AIMessage[],
    options?: AIProviderOptions,
  ): Promise<AIResponse> {
    const { systemPrompt, userMessages } = splitSystem(messages);

    const response = await this.client.messages.create({
      model: options?.model ?? DEFAULT_MODEL,
      max_tokens: options?.max_tokens ?? DEFAULT_MAX_TOKENS,
      temperature: options?.temperature ?? 0.3,
      ...(systemPrompt && { system: systemPrompt }),
      messages: userMessages.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
    });

    const text = response.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('');

    return {
      content: text,
      usage: {
        input_tokens: response.usage.input_tokens,
        output_tokens: response.usage.output_tokens,
        total_tokens:
          response.usage.input_tokens + response.usage.output_tokens,
      },
      model: response.model,
      provider: this.id,
    };
  }

  async *stream(
    messages: AIMessage[],
    options?: AIProviderOptions,
  ): AsyncIterable<AIStreamChunk> {
    const { systemPrompt, userMessages } = splitSystem(messages);

    const stream = this.client.messages.stream({
      model: options?.model ?? DEFAULT_MODEL,
      max_tokens: options?.max_tokens ?? DEFAULT_MAX_TOKENS,
      temperature: options?.temperature ?? 0.3,
      ...(systemPrompt && { system: systemPrompt }),
      messages: userMessages.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
    });

    for await (const event of stream) {
      if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        yield { type: 'text', text: event.delta.text };
      }
    }

    const final = await stream.finalMessage();
    yield {
      type: 'done',
      usage: {
        input_tokens: final.usage.input_tokens,
        output_tokens: final.usage.output_tokens,
        total_tokens:
          final.usage.input_tokens + final.usage.output_tokens,
      },
    };
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.send(
        [{ role: 'user', content: 'ping' }],
        { max_tokens: 5 },
      );
      return true;
    } catch {
      return false;
    }
  }
}

function splitSystem(messages: AIMessage[]) {
  const systemMsg = messages.find((m) => m.role === 'system');
  const userMessages = messages.filter((m) => m.role !== 'system');
  return { systemPrompt: systemMsg?.content, userMessages };
}
