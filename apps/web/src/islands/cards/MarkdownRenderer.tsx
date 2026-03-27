/**
 * MarkdownRenderer — Renders AI response text as formatted Markdown.
 *
 * Phase S2-4: Replaces plain `whitespace-pre-wrap` with proper Markdown rendering.
 * Supports: headings, bold, italic, lists, code blocks, tables, links.
 *
 * Includes:
 *   - Content sanitization (strips <think> blocks, HTML-like noise)
 *   - Error boundary (graceful fallback to plain text on render crash)
 *
 * Styling uses Tailwind prose classes + design token overrides for dark theme.
 */
import React, { memo, Component, type ErrorInfo, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownRendererProps {
  /** Raw markdown text to render */
  content: string;
  /** Additional CSS classes */
  className?: string;
}

// ─── Content Sanitization ────────────────────────────────────────────────────

/**
 * Sanitize AI response content before markdown rendering.
 * Removes <think> blocks, stray HTML-like tags, and other non-renderable noise.
 */
function sanitizeContent(text: string): string {
  let cleaned = text;

  // Strip <think>...</think> blocks (Claude extended thinking)
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/g, '');

  // Strip unclosed <think> blocks (partial streaming)
  const openIdx = cleaned.indexOf('<think>');
  if (openIdx !== -1) {
    cleaned = cleaned.slice(0, openIdx);
  }

  // Strip other unknown HTML-like tags that could break markdown parsing
  // Keep known safe tags: <br>, <hr>, <b>, <i>, <em>, <strong>, <code>, <pre>, <a>
  cleaned = cleaned.replace(/<\/?(?!br|hr|b|i|em|strong|code|pre|a\b)[a-z][a-z0-9]*(?:\s[^>]*)?>/gi, '');

  return cleaned.trim();
}

// ─── Plain Text Detection ────────────────────────────────────────────────────

/**
 * Detect if text is plain (no markdown formatting).
 * If so, we can skip the Markdown parser for performance.
 */
function isPlainText(text: string): boolean {
  // Check for common markdown patterns
  if (/^#{1,6}\s/.test(text)) return false;           // Headings
  if (/\*\*[^*]+\*\*/.test(text)) return false;       // Bold
  if (/\*[^*]+\*/.test(text)) return false;            // Italic
  if (/^[-*+]\s/m.test(text)) return false;            // Unordered list
  if (/^\d+\.\s/m.test(text)) return false;            // Ordered list
  if (/```/.test(text)) return false;                  // Code block
  if (/`[^`]+`/.test(text)) return false;              // Inline code
  if (/\[.+\]\(.+\)/.test(text)) return false;         // Links
  if (/\|.+\|/.test(text)) return false;               // Tables
  if (/^>\s/m.test(text)) return false;                // Blockquote
  return true;
}

// ─── Error Boundary ──────────────────────────────────────────────────────────

interface ErrorBoundaryState {
  hasError: boolean;
}

class MarkdownErrorBoundary extends Component<
  { children: ReactNode; fallbackText: string; className: string },
  ErrorBoundaryState
> {
  constructor(props: { children: ReactNode; fallbackText: string; className: string }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(_: Error): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.warn('[MarkdownRenderer] Render error, falling back to plain text:', error.message, errorInfo.componentStack);
  }

  render() {
    if (this.state.hasError) {
      // Fallback: render as plain pre-wrapped text
      return (
        <p className={`text-[var(--color-text)] text-[13px] leading-[1.75] whitespace-pre-wrap ${this.props.className}`}>
          {this.props.fallbackText}
        </p>
      );
    }
    return this.props.children;
  }
}

// ─── Markdown Renderer ───────────────────────────────────────────────────────

function MarkdownRendererInner({ content, className = '' }: MarkdownRendererProps) {
  // Sanitize content before rendering
  const sanitized = sanitizeContent(content);

  if (!sanitized) return null;

  // Short-circuit for plain text (no markdown)
  if (isPlainText(sanitized)) {
    return (
      <p className={`text-[var(--color-text)] text-[13px] leading-[1.75] whitespace-pre-wrap ${className}`}>
        {sanitized}
      </p>
    );
  }

  return (
    <MarkdownErrorBoundary fallbackText={sanitized} className={className}>
      <div className={`chat-markdown text-[var(--color-text)] text-[13px] leading-[1.75] ${className}`}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            // Headings
            h1: ({ children }) => (
              <h3 className="text-base font-bold text-[var(--color-heading)] mt-4 mb-2 first:mt-0">{children}</h3>
            ),
            h2: ({ children }) => (
              <h4 className="text-sm font-bold text-[var(--color-heading)] mt-3 mb-1.5 first:mt-0">{children}</h4>
            ),
            h3: ({ children }) => (
              <h5 className="text-[13px] font-semibold text-[var(--color-heading)] mt-2.5 mb-1 first:mt-0">{children}</h5>
            ),

            // Paragraphs
            p: ({ children }) => (
              <p className="mb-2 last:mb-0">{children}</p>
            ),

            // Bold & italic
            strong: ({ children }) => (
              <strong className="font-semibold text-[var(--color-heading)]">{children}</strong>
            ),
            em: ({ children }) => (
              <em className="italic text-[var(--color-text-secondary)]">{children}</em>
            ),

            // Lists
            ul: ({ children }) => (
              <ul className="list-disc pl-5 mb-2 space-y-0.5">{children}</ul>
            ),
            ol: ({ children }) => (
              <ol className="list-decimal pl-5 mb-2 space-y-0.5">{children}</ol>
            ),
            li: ({ children }) => (
              <li className="text-[13px] leading-[1.75]">{children}</li>
            ),

            // Code
            code: ({ className: codeClassName, children, ...props }) => {
              const isBlock = codeClassName?.startsWith('language-');
              if (isBlock) {
                return (
                  <pre className="bg-[var(--color-surface-raised)] border border-[var(--color-border)] rounded-lg px-3 py-2.5 my-2 overflow-x-auto">
                    <code className={`text-xs font-mono text-[var(--color-text)] ${codeClassName ?? ''}`}>
                      {children}
                    </code>
                  </pre>
                );
              }
              return (
                <code className="bg-[var(--color-surface-raised)] text-[var(--color-primary)] px-1.5 py-0.5 rounded text-xs font-mono" {...props}>
                  {children}
                </code>
              );
            },
            pre: ({ children }) => <>{children}</>,

            // Tables
            table: ({ children }) => (
              <div className="overflow-x-auto my-2">
                <table className="w-full text-xs border-collapse">{children}</table>
              </div>
            ),
            thead: ({ children }) => (
              <thead className="bg-[var(--color-surface-raised)]">{children}</thead>
            ),
            th: ({ children }) => (
              <th className="text-left px-3 py-2 font-semibold text-[var(--color-heading)] border-b border-[var(--color-border)]">{children}</th>
            ),
            td: ({ children }) => (
              <td className="px-3 py-1.5 border-b border-[var(--color-border)]/50">{children}</td>
            ),

            // Blockquotes
            blockquote: ({ children }) => (
              <blockquote className="border-l-2 border-[var(--color-primary)]/30 pl-3 my-2 text-[var(--color-text-secondary)] italic">
                {children}
              </blockquote>
            ),

            // Horizontal rule
            hr: () => (
              <hr className="border-[var(--color-border)] my-3" />
            ),

            // Links
            a: ({ href, children }) => (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--color-primary)] hover:underline"
              >
                {children}
              </a>
            ),
          }}
        >
          {sanitized}
        </ReactMarkdown>
      </div>
    </MarkdownErrorBoundary>
  );
}

export const MarkdownRenderer = memo(MarkdownRendererInner);
