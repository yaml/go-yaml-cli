import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const root = process.cwd();
const go = (args, env = {}) => execFileSync('go', args, {
  cwd: root, encoding: 'utf8', env: {...process.env, ...env},
});
const moduleDir = name => go(['list', '-m', '-f', '{{.Dir}}', name]).trim();
const library = moduleDir('go.yaml.in/yaml/v4');
const climit = moduleDir('github.com/climit-cc/climit');
const {buildSite} = await import(pathToFileURL(path.join(climit, 'web/build.mjs')));
const page = JSON.parse(go(['run', 'github.com/climit-cc/climit/cmd/site-config',
  'internal/tui/climit.yaml']));
page.help = (await fs.readFile(new URL('./help.html', import.meta.url), 'utf8')).trimEnd();

await buildSite({
  root, source: path.join(root, 'web'), cache: path.join(root, '.cache/web'),
  go, workspace: process.env.GOWORK, directories: [root, library], page,
  license: path.join(root, 'License'),
});
