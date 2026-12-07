import assert from 'node:assert/strict';
import { test } from 'node:test';

import { defaultDeployment } from '../dist/billing/deployment.js';
import { buildRatioConfig, rankModelSources } from '../dist/billing/ratio-config.js';
import { NewApiBuilder } from '../dist/services/newapi-builder.js';

const fx = { CNY: 7.3 };
const deployment = defaultDeployment(fx);

const deepseek = {
  id: 'deepseek',
  name: 'DeepSeek',
  models: {
    'deepseek-v4-pro': {
      id: 'deepseek-v4-pro',
      canonical_model_id: 'deepseek/deepseek-v4-pro-0813',
      cost: {
        input: 0.66,
        output: 1.98,
        cache_read: 0.022,
        schedule: {
          fallback: 'off_peak',
          timezone: 'UTC',
          windows: [
            {
              name: 'peak',
              weekdays: [1, 2, 3, 4, 5],
              hours: ['01:00-04:00', '06:00-10:00'],
              input: 1.32,
              output: 3.96,
              cache_read: 0.044,
            },
          ],
        },
      },
    },
  },
};

const tokenhub = {
  id: 'tencent-tokenhub',
  name: 'Tencent TokenHub',
  billing: { priority: 20, owner: 'tencent' },
  models: {
    'deepseek-v4-pro': {
      id: 'deepseek-v4-pro',
      canonical_model_id: 'deepseek/deepseek-v4-pro',
      cost: { input: 1.74, output: 3.48, cache_read: 0.145 },
    },
    'glm-5.4': {
      id: 'glm-5.4',
      canonical_model_id: 'zhipuai/glm-5.4',
      cost: { input: 1.4, output: 4.4, cache_read: 0.26 },
    },
    hy4: {
      id: 'hy4',
      canonical_model_id: 'tencent/hy4',
      cost: { input: 1, output: 2 },
    },
  },
};

const zai = {
  id: 'zai',
  name: 'Z.AI',
  billing: { priority: 20, owner: 'zhipuai' },
  models: {
    'glm-5.4': {
      id: 'glm-5.4',
      canonical_model_id: 'zhipuai/glm-5.4',
      cost: { input: 1.4, output: 4.4, cache_read: 0.26, cache_write: 0 },
    },
  },
};

const zhipuai = {
  id: 'zhipuai',
  name: 'Zhipu AI',
  currency: 'CNY',
  billing: { priority: 10 },
  models: {
    'glm-5.4': {
      id: 'glm-5.4',
      canonical_model_id: 'zhipuai/glm-5.4',
      cost: { input: 1, output: 3, cache_read: 0.2, cache_write: 0 },
    },
  },
};

const zaiCodingPlan = {
  id: 'zai-coding-plan',
  name: 'Z.AI Coding Plan',
  subscription: true,
  billing: { priority: 50, owner: 'zhipuai' },
  models: {
    'glm-5.4': {
      id: 'glm-5.4',
      canonical_model_id: 'zhipuai/glm-5.4',
      cost: { input: 0, output: 0 },
    },
  },
};

function exprOf(providers, modelId) {
  return buildRatioConfig(providers, deployment, fx).config.data.billing_expr[modelId];
}

test('native DeepSeek pricing and schedule win over a higher-priority host', () => {
  const expr = exprOf([tokenhub, deepseek], 'deepseek-v4-pro');
  assert.match(expr, /tier\("peak", p \* 1\.32 \+ cr \* 0\.044 \+ c \* 3\.96\)/);
  assert.match(expr, /tier\("off_peak", p \* 0\.66 \+ cr \* 0\.022 \+ c \* 1\.98\)/);
  assert.doesNotMatch(expr, /1\.74/);
});

test('Z.AI keeps its explicit zero cache-write price over a tie-breaking host', () => {
  assert.match(exprOf([tokenhub, zai], 'glm-5.4'), /cc \* 0/);
});

test('priority still orders native endpoints of the same vendor', () => {
  const [first, second] = rankModelSources([zhipuai, zai, tokenhub]).get('glm-5.4');
  assert.equal(first.id, 'zai');
  assert.equal(second.id, 'zhipuai');
});

test('a native endpoint missing its canonical ID keeps its priority', () => {
  const intl = {
    id: 'alibaba',
    billing: { priority: 30 },
    models: { 'qwen-plus': { cost: { input: 0.4, output: 1.2 } } },
  };
  const cn = {
    id: 'alibaba-cn',
    billing: { priority: 20, owner: 'alibaba' },
    models: {
      'qwen-plus': {
        canonical_model_id: 'alibaba/qwen-plus',
        cost: { input: 0.115, output: 0.287 },
      },
    },
  };
  assert.deepEqual(
    rankModelSources([cn, intl])
      .get('qwen-plus')
      .map((p) => p.id),
    ['alibaba', 'alibaba-cn'],
  );
});

test('subscription plans never take precedence as the native reference', () => {
  const sources = rankModelSources([zaiCodingPlan, zai]).get('glm-5.4');
  assert.deepEqual(
    sources.map((p) => p.id),
    ['zai', 'zai-coding-plan'],
  );
});

test("a host's own models are unaffected", () => {
  assert.equal(exprOf([tokenhub, deepseek, zai], 'hy4'), 'tier("standard", p * 1 + c * 2)');
});

test('models without a canonical owner fall back to provider priority', () => {
  const low = { id: 'a-low', models: { m: { cost: { input: 1, output: 1 } } } };
  const high = {
    id: 'z-high',
    billing: { priority: 5 },
    models: { m: { cost: { input: 2, output: 2 } } },
  };
  assert.equal(exprOf([low, high], 'm'), 'tier("standard", p * 2 + c * 2)');
});

test('a hosting provider pricing a contested model is reported', () => {
  const unpriced = {
    ...deepseek,
    models: { 'deepseek-v4-pro': { ...deepseek.models['deepseek-v4-pro'], cost: undefined } },
  };
  const { config, warnings } = buildRatioConfig([tokenhub, unpriced], deployment, fx);
  assert.match(config.data.billing_expr['deepseek-v4-pro'], /1\.74/);
  assert.ok(warnings.some((w) => w.includes('deepseek-v4-pro') && w.includes('tencent-tokenhub')));
});

test('NewAPI model metadata is attributed to the native vendor', () => {
  const builder = new NewApiBuilder(deployment, fx);
  const payload = builder.buildSyncPayload({
    providers: { [tokenhub.id]: tokenhub, [deepseek.id]: deepseek, [zai.id]: zai },
  });
  const vendorOf = (id) => payload.models.find((m) => m.model_name === id)?.vendor_name;
  assert.equal(vendorOf('deepseek-v4-pro'), 'DeepSeek');
  assert.equal(vendorOf('glm-5.4'), 'Z.AI');
  assert.equal(vendorOf('hy4'), 'Tencent TokenHub');
});
