/** Per-provider overrides for prompt parameters (T-006). */
export interface ProviderOverride {
    model?: string;
    max_tokens?: number;
    temperature?: number;
    system_prompt_suffix?: string;
    user_template_suffix?: string;
}
export interface PromptSpec {
    id: string;
    version: string;
    use_case: string;
    system_prompt: string;
    user_template: string;
    model: string;
    max_tokens: number;
    temperature: number;
    output_schema_ref?: string;
    /** Per-provider overrides keyed by provider ID (e.g., 'openai', 'anthropic'). T-006. */
    provider_overrides?: Record<string, ProviderOverride>;
}
export declare function renderTemplate(template: string, variables: Record<string, unknown>): string;
//# sourceMappingURL=types.d.ts.map