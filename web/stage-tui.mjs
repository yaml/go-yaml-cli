import fs from 'node:fs/promises';
import path from 'node:path';

const site = process.argv[2];
const names = await fs.readdir(site);
const tui = path.join(site, 'tui');
await fs.mkdir(tui);
for (const name of names) {
  if (name !== '.nojekyll') await fs.rename(path.join(site, name), path.join(tui, name));
}
await fs.copyFile(new URL('redirect.html', import.meta.url), path.join(site, 'index.html'));
