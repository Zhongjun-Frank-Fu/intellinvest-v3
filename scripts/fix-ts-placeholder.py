"""Replace all ${ts} and \\${ts} in _initTemplates with __TS__ placeholder."""
path = 'apps/web/src/pages/demov1.1-chat.astro'
with open(path, 'r', encoding='utf-8') as f:
    content = f.read()

start = content.find('function _initTemplates()')
end = content.find('if (false as boolean)')

if start < 0 or end < 0:
    print(f'Markers not found: start={start}, end={end}')
    exit(1)

before = content[:start]
middle = content[start:end]
after = content[end:]

# Replace all variants of ${ts} interpolation with literal __TS__
# The template strings use backticks, so ${ts} would be interpolated
count1 = middle.count('\\\\${ts}')
count2 = middle.count('\\${ts}')
count3 = middle.count('${ts}')

middle = middle.replace('\\\\${ts}', '__TS__')
middle = middle.replace('\\${ts}', '__TS__')
# Only replace remaining ${ts} that aren't ${ts2} etc
import re
middle = re.sub(r'\$\{ts\}(?!2)', '__TS__', middle)

print(f'Replaced: \\\\${{ts}}={count1}, \\${{ts}}={count2}, ${{ts}}={count3-count2}')

content = before + middle + after

# Also update the card rendering to replace __TS__ with actual timestamp
content = content.replace(
    "cardContainer.innerHTML = cardHTML.replace(/\\$\\{ts\\}/g, ts2);",
    "cardContainer.innerHTML = cardHTML.replace(/__TS__/g, ts2);"
)

with open(path, 'w', encoding='utf-8') as f:
    f.write(content)
print('Done')
