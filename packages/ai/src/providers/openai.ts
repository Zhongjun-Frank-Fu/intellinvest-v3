import OpenAI from 'openai';
import type {
  AIProvider,
  AIMessage,
  AIProviderOptions,
  AIResponse,
  AIStreamChunk,
} from './types.js';

const DEFAULT_MODEL = 'gpt-4o';
const DEFAULT_MAX_TOKENS = 4096;

export class OpenAIProvider implements AIProvider {
  readonly id = 'openai';
  private client: OpenAI;

  constructor(apiKey: string) {
    this.client = new OpenAI({ apiKey });
  }

  async send(
    messages: AIMessage[],
    options?: AIProviderOptions,
  ): Promise<AIResponse> {
    const response = await this.client.chat.completions.create({
      model: (options?.model && !options.model.includes('claude')) ? options.model : DEFAULT_MODEL,
      max_tokens: options?.max_tokens ?? DEFAULT_MAX_TOKENS,
      temperature: options?.temperature ?? 0.3,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    });

    const choice = response.choices[0];
    const usage = response.usage;

    return {
      content: choice?.message?.content ?? '',
      usage: {
        input_tokens: usage?.prompt_tokens ?? 0,
        output_tokens: usage?.completion_tokens ?? 0,
        total_tokens: usage?.total_tokens ?? 0,
      },
      model: response.model,
      provider: this.id,
    };
  }

  async *stream(
    messages: AIMessage[],
    options?: AIProviderOptions,
  ): AsyncIterable<AIStreamChunk> {
    const stream = await this.client.chat.completions.create({
      model: (options?.model && !options.model.includes('claude')) ? options.model : DEFAULT_MODEL,
      max_tokens: options?.max_tokens ?? DEFAULT_MAX_TOKENS,
      temperature: options?.temperature ?? 0.3,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
      stream: true,
      stream_options: { include_usage: true },
    });

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;
      if (delta?.content) {
        yield { type: 'text', text: delta.content };
      }
      if (chunk.usage) {
        yield {
          type: 'done',
          usage: {
            input_tokens: chunk.usage.prompt_tokens ?? 0,
            output_tokens: chunk.usage.completion_tokens ?? 0,
            total_tokens: chunk.usage.total_tokens ?? 0,
          },
        };
      }
    }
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
