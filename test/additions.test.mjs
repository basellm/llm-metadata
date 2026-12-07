import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DataProcessor } from '../dist/services/data-processor.js';
import { I18nService } from '../dist/services/i18n-service.js';

const processor = new DataProcessor(new I18nService(process.cwd()));

const source = {
  acme: {
    id: 'acme',
    models: { listed: { id: 'listed', name: 'Listed', cost: { input: 1, output: 2 } } },
  },
};

function processCatalog(overrides) {
  const normalized = processor.injectManualProviders(
    { providers: structuredClone(source) },
    overrides,
  );
  return processor.processAllData(normalized, overrides, new Set(Object.keys(source))).providers;
}

test('an addition fills a model models.dev does not list', () => {
  const providers = processCatalog({
    additions: { 'acme/fresh': { name: 'Fresh', cost: { input: 3 } } },
  });
  assert.equal(providers.acme.models.fresh.name, 'Fresh');
  assert.equal(providers.acme.models.fresh.cost.input, 3);
});

test('models.dev wins once it lists the added model', () => {
  const providers = processCatalog({
    additions: { 'acme/listed': { name: 'Ours', cost: { input: 9 } } },
  });
  assert.deepEqual(providers.acme.models.listed.cost, { input: 1, output: 2 });
  assert.equal(providers.acme.models.listed.name, 'Listed');
});

test('an addition for a provider models.dev lacks gets a placeholder provider', () => {
  const providers = processCatalog({ additions: { 'newco/model': { name: 'Model' } } });
  assert.equal(providers.newco.models.model.name, 'Model');
});

test('an override only corrects models that models.dev lists', () => {
  const providers = processCatalog({
    models: { 'acme/listed': { cost: { input: 5 } }, 'acme/missing': { name: 'Missing' } },
  });
  assert.equal(providers.acme.models.listed.cost.input, 5);
  assert.equal(providers.acme.models.missing, undefined);
});

test('an alias carries the listed model it names, price included', () => {
  const providers = processCatalog({
    additions: { 'acme/listed-0813': { aliasOf: 'listed', name: 'Listed 0813' } },
  });
  const alias = providers.acme.models['listed-0813'];
  assert.equal(alias.id, 'listed-0813');
  assert.equal(alias.name, 'Listed 0813');
  assert.deepEqual(alias.cost, providers.acme.models.listed.cost);
  assert.notEqual(alias.cost, providers.acme.models.listed.cost);
});

test('an alias of a model models.dev does not list is ignored and reported', () => {
  const overrides = { additions: { 'acme/orphan': { aliasOf: 'gone' } } };
  assert.equal(processCatalog(overrides).acme.models.orphan, undefined);
  const [warning] = processor.coverageWarnings(source, overrides);
  assert.match(warning, /^additions: acme\/orphan: aliasOf "gone" isn't a model models\.dev lists/);
});

test('stale additions and orphaned overrides are reported', () => {
  const warnings = processor.coverageWarnings(source, {
    models: { 'acme/listed': {}, 'acme/gone': {} },
    additions: { 'acme/listed': {}, 'acme/fresh': {} },
  });
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /^additions: acme\/listed: models\.dev now lists this model/);
  assert.match(warnings[1], /^overrides: acme\/gone: models\.dev doesn't list this model/);
});
