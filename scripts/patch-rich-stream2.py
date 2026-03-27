"""Patch chat page: replace streaming block using line markers."""

path = 'apps/web/src/pages/demov1.1-chat.astro'
with open(path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

# Find start and end markers
start_idx = None
end_idx = None

for i, line in enumerate(lines):
    if '// --- Simulated streaming (demo) or real API streaming ---' in line:
        start_idx = i
    if start_idx and '// Legacy demoFallback' in line:
        end_idx = i
        break
    if start_idx and '// Template initializer' in line:
        end_idx = i
        break

if start_idx is None or end_idx is None:
    print(f"ERROR: markers not found. start={start_idx}, end={end_idx}")
    # Try alternate marker
    for i, line in enumerate(lines):
        if 'Simulated streaming' in line:
            print(f"  Found 'Simulated streaming' at line {i+1}: {line.rstrip()}")
        if 'demoFallback' in line or 'demoFallbackInit' in line:
            print(f"  Found fallback at line {i+1}: {line.rstrip()}")
    exit(1)

print(f"Found: streaming block lines {start_idx+1}-{end_idx+1}")

new_block = '''        // --- Rich streaming: text intro + card rendering ---
        {
          const templateKey = detectIntent(msgText);
          const responseText = demoIntros[templateKey ?? 'default'];

          const effectiveStreamFn = streamFn || ((_message: string, cbs: { onChunk: (t: string) => void; onDone: () => void; onError: (e: any) => void }) => {
            const words = responseText.split(' ');
            let i = 0;
            const interval = setInterval(() => {
              if (i < words.length) {
                cbs.onChunk((i === 0 ? '' : ' ') + words[i]);
                i++;
              } else {
                clearInterval(interval);
                cbs.onDone();
              }
            }, 30);
          });

          // DOM: avatar + wrapper(space-y-4) > textBubble + [card]
          const streamMsg = document.createElement('div');
          streamMsg.className = 'flex items-start gap-4 max-w-4xl mx-auto msg-enter';
          const wrapper = document.createElement('div');
          wrapper.className = 'flex-1 space-y-4';
          const streamBubble = document.createElement('div');
          streamBubble.className = 'bg-[var(--color-surface)] p-5 rounded-xl rounded-tl-none border border-[var(--color-border)] shadow-sm max-w-2xl';
          const streamText = document.createElement('p');
          streamText.className = 'text-[var(--color-text)] text-sm leading-relaxed whitespace-pre-wrap';
          streamBubble.appendChild(streamText);
          wrapper.appendChild(streamBubble);
          streamMsg.innerHTML = `<div class="w-10 h-10 rounded-full bg-[var(--color-primary)] flex items-center justify-center shrink-0 text-white shadow-lg shadow-[var(--color-primary)]/20"><span class="material-symbols-outlined">auto_awesome</span></div>`;
          streamMsg.appendChild(wrapper);

          let fullText = '';
          let intentFromApi: string | null = null;
          setTimeout(() => {
            effectiveStreamFn(msgText, {
              onChunk: (text: string) => {
                if (!fullText) typing.replaceWith(streamMsg);
                fullText += text;
                streamText.textContent = fullText;
                const sc = messagesArea.closest('.overflow-y-auto') ?? messagesArea;
                sc.scrollTop = sc.scrollHeight;
              },
              onDone: () => {
                if (!fullText) { typing.replaceWith(streamMsg); streamText.textContent = '(Empty response)'; }
                const ts2 = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
                const timeEl = document.createElement('span');
                timeEl.className = 'text-[10px] text-[var(--color-text-muted)] mt-2 block';
                timeEl.textContent = `${ts2} \\u00b7 AI Agent v4.2 \\u00b7 Claude Sonnet 4.6`;
                streamBubble.appendChild(timeEl);

                // Render rich HTML card if intent was detected
                const cardKey = intentFromApi ?? templateKey;
                if (cardKey && _chatTemplates) {
                  const cardHTML = _chatTemplates[cardKey];
                  if (cardHTML) {
                    const cardContainer = document.createElement('div');
                    cardContainer.className = 'fade-up';
                    // Interpolate timestamp into template
                    cardContainer.innerHTML = cardHTML.replace(/\\$\\{ts\\}/g, ts2);
                    wrapper.appendChild(cardContainer);
                    const sc2 = messagesArea.closest('.overflow-y-auto') ?? messagesArea;
                    sc2.scrollTop = sc2.scrollHeight;
                  }
                }
              },
              onError: () => {
                if (!fullText) { typing.replaceWith(streamMsg); streamText.textContent = 'Sorry, an error occurred. Please try again.'; }
              },
              onIntent: (data: { template_key: string }) => { intentFromApi = data.template_key; },
            } as any);
          }, 800);
        }

'''

# Replace lines from start_idx to end_idx (exclusive)
lines[start_idx:end_idx] = [new_block]

# Also rename _demoFallback to ensure templates get initialized
# Find the _demoFallback function and make it auto-init _chatTemplates on first message
for i, line in enumerate(lines):
    if 'function _demoFallback()' in line or 'function _demoFallbackInit(' in line:
        # Change to a self-invoking init that just builds the templates
        lines[i] = line.replace('function _demoFallback()', 'function _demoFallbackInit(ts: string)').replace('function _demoFallbackInit(ts: string)', 'function _demoFallbackInit(ts: string)')
        break

with open(path, 'w', encoding='utf-8') as f:
    f.writelines(lines)

print("Patches applied successfully!")
