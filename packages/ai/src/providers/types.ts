export interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AIProviderOptions {
  model?: string;
  temperature?: number;
  max_tokens?: number;
}

export interface AIResponse {
  content: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
  };
  model: string;
  provider: string;
}

export interface AIStreamChunk {
  type: 'text' | 'done';
  text?: string;
  usage?: AIResponse['usage'];
}

export interface AIProvider {
  readonly id: string;

  send(
    messages: AIMessage[],
    options?: AIProviderOptions,
  ): Promise<AIResponse>;

  stream(
    messages: AIMessage[],
    options?: AIProviderOptions,
  ): AsyncIterable<AIStreamChunk>;

  healthCheck(): Promise<boolean>;
}
