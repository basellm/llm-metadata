import assert from 'node:assert/strict';
import { test } from 'node:test';

import { defaultDeployment } from '../dist/billing/deployment.js';
import { collectHostedModels } from '../dist/services/hosted-models.js';
import { NewApiBuilder } from '../dist/services/newapi-builder.js';

const open = {
  name: 'Host name',
  description: 'Host copy',
  open_weights: true,
  reasoning: true,
  limit: { context: 128000 },
  cost: { input: 9, output: 9 },
};
const hostsListing = (entries) =>
  Object.fromEntries(
    Object.entries(entries).map(([hostId, models]) => [hostId, { id: hostId, models }]),
  );

const source = hostsListing({
  h1: {
    'deepseek-ai/Open-1': open,
    'open-1': open,
    'someone/Open-1-abliterated': open,
    'deepseek-ai/Open-1-abliterated': open,
    'deepseek-ai/Closed-1': { ...open, open_weights: false },
    'deepseek-ai/Sold': open,
    'deepseek-ai/Rare': open,
  },
  h2: {
    'deepseek-ai/Open-1': open,
    'someone/Open-1-abliterated': open,
    'deepseek-ai/Closed-1': { ...open, open_weights: false },
    'deepseek-ai/Sold': open,
    'deepseek-ai/Rare': open,
  },
  h3: {
    'Open-1': open,
    'open-1': open,
    'someone/Open-1-abliterated': open,
    'deepseek-ai/Closed-1': { ...open, open_weights: false },
    'deepseek-ai/Sold': open,
  },
  h4: { 'Open-1': { ...open, reasoning: false }, 'open-1': open },
});

const deepseek = {
  id: 'deepseek',
  name: 'DeepSeek',
  lobeIcon: 'DeepSeek.Color',
  models: { Sold: { id: 'Sold', name: 'Sold', description: 'Official' } },
};
const published = { providers: { deepseek } };
const hosted = collectHostedModels(source, published, new Map([['deepseek-ai', 'deepseek']]));

test('hosted copies attributed by the vendor organization are collected', () => {
  assert.deepEqual(Object.keys(hosted.providers.deepseek.models).sort(), ['Open-1', 'open-1']);
  assert.equal(hosted.providers.deepseek.name, 'DeepSeek');
});

test('fine-tunes, closed weights, rare IDs and published IDs are left out', () => {
  const ids = Object.keys(hosted.providers.deepseek.models);
  for (const id of ['Open-1-abliterated', 'Closed-1', 'Rare', 'Sold']) {
    assert.ok(!ids.includes(id), id);
  }
});

test('hosted entries keep the majority metadata and drop host-specific fields', () => {
  const model = hosted.providers.deepseek.models['Open-1'];
  assert.equal(model.reasoning, true);
  assert.deepEqual(model.limit, { context: 128000 });
  assert.equal(model.name, 'Open-1');
  assert.equal(model.cost, undefined);
  assert.equal(model.description, undefined);
});

test('NewAPI metadata adds hosted models without displacing published ones', () => {
  const builder = new NewApiBuilder(defaultDeployment({}), {});
  const withSold = {
    providers: {
      deepseek: {
        ...hosted.providers.deepseek,
        models: { ...hosted.providers.deepseek.models, Sold: { id: 'Sold' } },
      },
    },
  };
  const { models } = builder.buildSyncPayload(published, undefined, withSold);
  const byName = Object.fromEntries(models.map((m) => [m.model_name, m]));
  assert.equal(byName.Sold.description, 'Official');
  assert.equal(byName['Open-1'].vendor_name, 'DeepSeek');
  assert.equal(byName['Open-1'].icon, 'DeepSeek.Color');
  assert.equal(models.length, 3);
});
