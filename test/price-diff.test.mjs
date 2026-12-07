import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { diffSnapshots, formatMarkdown, readSnapshot } from '../dist/price-diff.js';

const base = {
  exprs: { kept: 'tier("standard", p * 1)', moved: 'tier("standard", p * 2)', gone: 'x' },
  vendors: { kept: 'A', moved: 'Host' },
};
const head = {
  exprs: { kept: 'tier("standard", p * 1)', moved: 'tier("standard", p * 3)', fresh: 'y' },
  vendors: { kept: 'A', moved: 'Owner' },
};

test('reports added, removed, changed and re-attributed models', () => {
  assert.deepEqual(diffSnapshots(base, head), {
    added: ['fresh'],
    removed: ['gone'],
    changed: [
      { model: 'moved', before: 'tier("standard", p * 2)', after: 'tier("standard", p * 3)' },
    ],
    vendorChanged: [{ model: 'moved', before: 'Host', after: 'Owner' }],
  });
});

test('says so when nothing changed', () => {
  assert.match(formatMarkdown(diffSnapshots(base, base)), /No pricing or vendor changes/);
});

test('model IDs cannot break out of their code spans', () => {
  const hostile = { exprs: { 'a`b\n#### Merged': 'p' }, vendors: {} };
  const markdown = formatMarkdown(diffSnapshots({ exprs: {}, vendors: {} }, hostile));
  assert.match(markdown, /^- `` a`b #### Merged ``$/m);
  assert.doesNotMatch(markdown, /^#### Merged/m);
});

test('reads a NewAPI output directory and rejects anything else', () => {
  const dir = mkdtempSync(join(tmpdir(), 'price-diff-'));
  try {
    writeFileSync(
      join(dir, 'ratio_config-v1-base.json'),
      JSON.stringify({ data: { billing_mode: {}, billing_expr: { m: 'e' } } }),
    );
    writeFileSync(
      join(dir, 'models.json'),
      JSON.stringify({ success: true, data: [{ model_name: 'm', vendor_name: 'V' }] }),
    );
    assert.deepEqual(readSnapshot(dir), { exprs: { m: 'e' }, vendors: { m: 'V' } });

    writeFileSync(join(dir, 'models.json'), JSON.stringify({ data: {} }));
    assert.throws(() => readSnapshot(dir), /not a NewAPI output directory/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
