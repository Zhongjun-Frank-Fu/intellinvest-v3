"""Escape ${ts} inside _initTemplates so they become literal strings."""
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

# Replace ${ts} with escaped version
old = '${ts}'
new = '\\${ts}'
count = middle.count(old)
middle = middle.replace(old, new)
print(f'Escaped {count} occurrences')

content = before + middle + after
with open(path, 'w', encoding='utf-8') as f:
    f.write(content)
print('Done')
