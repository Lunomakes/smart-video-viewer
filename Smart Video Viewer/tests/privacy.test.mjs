import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('history scan checks even deleted, oversized and binary blobs without logging matches', t => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'privacy-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(path.join(cwd, 'scripts'));
  const script = path.join(cwd, 'scripts/privacy-check.mjs');
  copyFileSync(new URL('../../scripts/privacy-check.mjs', import.meta.url), script);
  const git = (...args) => execFileSync('git', args, { cwd });
  const commit = () => git('-c', 'user.name=Test', '-c', 'user.email=test@example.com',
    '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture');
  const scan = (...refs) => spawnSync(process.execPath, [script, '--history', ...refs], { cwd, encoding: 'utf8' });
  git('init', '-q');
  const marker = 'fixture' + '@invalid.test';
  writeFileSync(path.join(cwd, 'large'), Buffer.concat([Buffer.alloc(1100000), Buffer.from('\n' + marker)]));
  writeFileSync(path.join(cwd, 'empty'), '');
  writeFileSync(path.join(cwd, 'binary'), Buffer.from([0, 10, 255, 10]));
  git('add', 'large', 'empty', 'binary');
  commit();
  git('rm', '-q', 'large');
  writeFileSync(path.join(cwd, 'small'), 'clean');
  git('add', 'small');
  commit();
  const result = scan('HEAD', 'HEAD~1');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /history blob [a-f0-9]+: non-placeholder email/);
  assert.match(result.stderr, /1 file\(s\) require privacy review/);
  assert.ok(!(result.stdout + result.stderr).includes(marker));
  const clean = scan('HEAD~1..HEAD');
  assert.equal(clean.status, 0, clean.stderr);
  assert.match(clean.stdout, /passed for 1 files/);
  assert.notEqual(scan('invalid-revision').status, 0);
});
