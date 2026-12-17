import {pathToFileURL} from 'node:url';
import path from 'node:path';

const {test, expect} = await import(pathToFileURL(path.resolve(
  '.cache/web/node_modules/@playwright/test/index.mjs')));

const screen = page => page.evaluate(() => window.yamlBrowser.screen());
const action = (page, name, text = '') => page.evaluate(([name, text]) => window.yamlAction(name, text), [name, text]);
const key = (page, text) => page.evaluate(text => window.yamlInput(text), text);
const sessionKey = 'go-yaml:/go-yaml/tui/:session';
async function open(page) {
  await page.goto('/go-yaml/tui/');
  await expect.poll(() => page.evaluate(() => window.yamlBrowser?.screen() || '')).toContain('OUTPUT-1');
}
async function editSession(page, source) {
  await action(page, 'settings');
  await expect(page.locator('#editor-dialog')).toBeVisible();
  // Use the editor's public DOM input, with Vim select-all replacement.
  await page.locator('#editor-mode').selectOption('vim');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Escape');
  await page.keyboard.type('ggVG');
  await page.keyboard.type('c');
  await page.keyboard.insertText(source);
  await page.locator('#apply').click();
  await expect(page.locator('#editor-dialog')).not.toBeVisible();
}

test('shared CLI, processing, editor, persistence and tab rendering', async ({page}) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await open(page);
  await expect(page.getByRole('navigation', {name: 'CLI actions'}).getByRole('button')).toHaveCount(4);
  await key(page, '\x0c\x0c'); // focus input, then clear
  await action(page, 'paste', 'a:\n');
  await expect.poll(() => screen(page)).toContain('a:');
  await page.locator('.xterm-rows').getByText('[⟶]', {exact: true}).click();
  await expect.poll(() => screen(page)).toMatch(/2 ⟶/);
  await action(page, 'paste', 'b: 123\n');
  await expect.poll(() => screen(page)).toMatch(/⟶\s+b: 123/);
  await expect(page.getByRole('button', {name: 'Insert tab', exact: true})).toHaveCount(0);
  await key(page, '\x16');
  await expect(page.locator('#editor-dialog')).toBeVisible();
  await page.locator('#cancel').click();
  await editSession(page, 'layout: columns\nlive: true\ninput: "a: b\\n"\noutputs:\n  1:\n    format: yaml\n  2:\n    format: json-pretty\n');
  await expect.poll(() => screen(page)).toContain('"a": "b"');
  await page.reload();
  await expect(page.locator('#status')).toBeEmpty();
  await expect.poll(() => screen(page)).toContain('"a": "b"');
  await page.setViewportSize({width: 1100, height: 720});
  await expect.poll(() => screen(page)).toContain('OUTPUT-2');
  expect(await page.evaluate(() => localStorage.getItem('go-yaml:/go-yaml/tui/:session'))).toContain('plugins: {}');
  expect(errors).toEqual([]);
});

test('invalid edits and unsupported plugin settings', async ({page}) => {
  await open(page);
  await editSession(page, 'layout: columns\nlive: true\ninput: "a: b\\n"\noutputs:\n  1:\n    plugins:\n      alias-data:\n        file: missing.yaml\n    format: yaml\n');
  await expect.poll(() => screen(page)).toContain('file is unavailable');
  await action(page, 'settings');
  await page.locator('#editor-mode').selectOption('vim');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Escape'); await page.keyboard.type('ggVGc');
  await page.keyboard.insertText('outputs: ['); await page.locator('#apply').click();
  await expect(page.locator('#editor-error')).not.toBeEmpty();
  await expect(page.locator('#editor-dialog')).toBeVisible();
  await page.locator('#cancel').click();
  expect(await page.evaluate(key => localStorage.getItem(key), sessionKey)).toContain('file: missing.yaml');
});

test('only Events detailed displays implicitness flags', async ({page}) => {
  await page.setViewportSize({width: 1800, height: 900});
  await open(page);
  const session = format =>
    `layout: columns\nlive: true\ninput: "a: 'b'\\n"\noutputs:\n  1:\n    format: ${format}\n`;
  await editSession(page, session('events'));
  await expect.poll(() => screen(page)).toContain('style: Single');
  await expect.poll(() => screen(page)).not.toContain('implicit:');
  await editSession(page, session('events-detailed'));
  await expect.poll(() => screen(page)).toContain('implicit: false');
  await expect.poll(() => screen(page)).toContain('quoted-implicit: true');
});

test('Wasm output matches the native CLI and cancelled jobs cannot win', async ({page}, testInfo) => {
  const {execFileSync} = await import('node:child_process');
  const path = await import('node:path');
  const binary = path.resolve(`.cache/web/native-${testInfo.workerIndex}`);
  execFileSync('go', ['build', '-o', binary, './cmd/go-yaml'], {
    env: {...process.env, GOWORK: path.resolve('.cache/cli-work/go.work')},
  });
  await open(page);
  const formats = {
    '-y': 'yaml', '-Y': 'yaml-preserved', '-j': 'json', '-J': 'json-pretty',
    '-t': 'tokens', '-T': 'tokens-detailed', '-e': 'events', '-E': 'events-detailed',
    '-n': 'nodes', '-N': 'nodes-detailed',
  };
  const cases = Object.entries(formats).map(([flag, format]) => ({
    args: [flag], format, input: '---\na: &x [1, two]\nb: *x\n---\nc: 3\n',
  }));
  cases.push(
    {args: ['-e', '--event-summary'], format: 'events', input: "a: 'b'\n"},
    {args: ['-y', '-o', 'indent=4,explicit-start'], format: 'yaml',
      options: ['indent=4', 'explicit-start'], input: 'a: {b: c}\n'},
    {args: ['-y', '--plugin', '{alias-data: {data: {name: value}}}'], format: 'yaml',
      sections: {plugins: {'alias-data': {data: {name: 'value'}}}}, input: 'a: *name\n'},
    {args: ['-y', '--plugin', '{tab-indent: {mode: tabs}}'], format: 'yaml',
      sections: {plugins: {'tab-indent': {mode: 'tabs'}}}, input: 'a:\n\tb: c\n'},
    {args: ['-y', '--plugin', 'merge-key'], format: 'yaml',
      sections: {plugins: {'merge-key': true}}, input: 'a: &x {b: c}\nd: {<<: *x}\n'},
    {args: ['-y', '--plugin', 'yaml-parser=go-yaml'], format: 'yaml',
      sections: {plugins: {'yaml-parser': 'go-yaml'}}, input: 'a: b\n'},
    {args: ['-J', '--type', 'map[string]string'], format: 'json-pretty',
      fields: {type: 'map[string]string'}, input: 'a: b\n'},
  );
  const run = (pane, id) => page.evaluate(({pane, id}) =>
    window.yamlBrowser.run(99, pane.input, JSON.stringify(pane.args), id, JSON.stringify(pane)),
  {pane, id});
  for (const sample of cases) {
    const expected = execFileSync(binary, sample.args, {input: sample.input, encoding: 'utf8'});
    const result = await run(sample, 42);
    expect(result.error, JSON.stringify(sample.args)).toBe('');
    expect(result.text, JSON.stringify(sample.args)).toBe(expected);
  }
  for (const [input, plugins, valid] of [
    ['a: [', {}, false],
    ['[[[a]]]', {'loader-limits': {depth: 1}}, false],
    ['[[[a]]]', {'error-format': {v3: {}}}, true],
  ]) {
    const result = await run({format: 'yaml', input, args: [], sections: {plugins}}, 43);
    expect(result.error === '').toBe(valid);
  }
  const result = await page.evaluate(async () => {
    const run = (input, id) => window.yamlBrowser.run(99, input, '[]', id,
      JSON.stringify({input, format: 'yaml'}));
    const obsolete = run('a: old\n', 100);
    const current = run('a: current\n', 101);
    window.yamlBrowser.cancelRun(99, 100);
    return [await obsolete, await current];
  });
  expect(result[0].error).toBe('Cancelled');
  expect(result[1].text).toBe('a: current\n');
});

test('share links load across browser and native conversions', async ({page}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await editSession(page, 'layout: columns\nlive: true\ninput: "who: *USER\\n"\noutputs:\n  1:\n    plugins:\n      alias-data:\n        env: true\n    format: yaml\n');
  await expect.poll(() => screen(page)).toContain('who: yaml');
  await action(page, 'share');
  await expect.poll(() => screen(page)).toContain('[↑]  Share URL copied');
  await expect.poll(() => screen(page)).toContain('OUTPUT-1');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).pathname).toBe('/go-yaml/tui/');
  expect(link).toContain('#session=v1.');
  await page.goto('about:blank');
  const oldLink = new URL(link);
  oldLink.pathname = '/go-yaml/';
  await page.goto(oldLink.href);
  await expect.poll(() => new URL(page.url()).hash).toBe('');
  expect(new URL(page.url()).pathname).toBe('/go-yaml/tui/');
  expect(new URL(page.url()).searchParams.has('refresh')).toBe(false);
  await page.reload();
  await expect.poll(() => screen(page)).toContain('who: yaml');
  const {execFileSync} = await import('node:child_process');
  const native = '.cache/web/share-native';
  execFileSync('go', ['build', '-o', native, './cmd/go-yaml'], {env: {...process.env, GOWORK: process.cwd() + '/.cache/cli-work/go.work'}});
  const {inflateSync} = await import('node:zlib');
  const yaml = inflateSync(Buffer.from(new URL(link).hash.split('v1.')[1], 'base64url')).toString();
  expect(yaml).toContain('*USER');
  const shared = execFileSync(native, ['--share', '-'], {input: yaml, encoding: 'utf8'}).trim();
  expect(new URL(shared).pathname).toBe('/go-yaml/tui/');
  const nativeLink = new URL(link).origin + '/go-yaml/tui/' + new URL(shared).search + new URL(shared).hash;
  await page.goto('/go-yaml/tui/');
  await expect.poll(() => screen(page)).toContain('OUTPUT-1');
  await page.goto(nativeLink);
  await expect.poll(() => new URL(page.url()).hash).toBe('');
  expect(new URL(page.url()).searchParams.has('refresh')).toBe(false);
  await action(page, 'paste', nativeLink);
  await expect.poll(() => screen(page)).toContain('[↑]  Share URL imported');
  await expect.poll(() => screen(page)).toContain('who: yaml');
});
