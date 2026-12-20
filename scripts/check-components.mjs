/**
 * Guard against h(Component) references whose definitions were deleted.
 */
import fs from 'node:fs';

const source = fs.readFileSync('src/client.js', 'utf8');
const defined = new Set();

for (const pattern of [
  /function\s+([A-Za-z_$][\w$]*)\s*\(/g,
  /const\s+([A-Za-z_$][\w$]*)\s*=/g,
  /let\s+([A-Za-z_$][\w$]*)\s*=/g,
  /class\s+([A-Za-z_$][\w$]*)\s+extends/g,
]) {
  for (const match of source.matchAll(pattern)) defined.add(match[1]);
}

const used = new Set();
for (const match of source.matchAll(/\bh\(([A-Za-z_$][\w$]*)/g)) used.add(match[1]);

const suspicious = [...used].filter((name) => !defined.has(name));
if (suspicious.length > 0) {
  console.error(`used but never defined: ${suspicious.join(', ')}`);
  process.exit(1);
}
console.log(`ok: ${used.size} rendered identifiers, all defined`);
