// new-api 倍率同步载荷（/api/ratio_config 形状）：全部模型以 tiered_expr 表达式计费，
// 不含 model_ratio / completion_ratio / cache_ratio / model_price。
// 构建脚本（静态预设）与 Web UI（按部署配置即时生成 / 导出）共用同一生成逻辑。

import type { ModelCost, ProviderBillingRule } from './cost.js';
import { buildDeploymentBillingExpr, type NewApiDeployment } from './deployment.js';

export interface NewApiPriceConfig {
  data: {
    /** 计费模式（恒为 "tiered_expr"） */
    billing_mode: Record<string, 'tiered_expr'>;
    /** 计费表达式（expr-lang 语法，系数单位 quota-USD / 1M tokens；按次为 fixed(quota-USD)） */
    billing_expr: Record<string, string>;
  };
  message: string;
  success: boolean;
}

/** 生成价格配置所需的最小模型形状 */
export interface RatioConfigModel {
  cost?: ModelCost;
  /** models.dev 规范模型 ID（"<原厂>/<模型>"，如 "deepseek/deepseek-v4-pro"） */
  canonical_model_id?: string;
}

/** 生成价格配置所需的最小供应商形状 */
export interface RatioConfigProvider {
  id: string;
  models: Record<string, RatioConfigModel>;
  billing?: ProviderBillingRule;
  subscription?: boolean;
}

export interface RatioConfigResult {
  config: NewApiPriceConfig;
  warnings: string[];
}

function priorityOf(provider: RatioConfigProvider): number {
  return provider.billing?.priority ?? 0;
}

/** 按优先级降序、ID 升序排列供应商，保证同名模型冲突解析的确定性 */
export function sortByPriority<T extends RatioConfigProvider>(providers: readonly T[]): T[] {
  return [...providers].sort((a, b) => priorityOf(b) - priorityOf(a) || a.id.localeCompare(b.id));
}

function canonicalOwnerOf(model: RatioConfigModel | undefined): string | undefined {
  const id = model?.canonical_model_id;
  const slash = id ? id.indexOf('/') : -1;
  return id && slash > 0 ? id.slice(0, slash).toLowerCase() : undefined;
}

function endpointOwnerOf(provider: RatioConfigProvider): string {
  return (provider.billing?.owner ?? provider.id).toLowerCase();
}

/**
 * 同名模型的原厂集合：取各候选副本 canonical_model_id 的前缀。
 * 同一厂商的部分端点缺少规范 ID 时，仍可借其他端点的副本认定原厂。
 */
function modelOwners(sources: readonly RatioConfigProvider[], modelId: string): Set<string> {
  const owners = new Set<string>();
  for (const provider of sources) {
    const owner = canonicalOwnerOf(provider.models[modelId]);
    if (owner) owners.add(owner);
  }
  return owners;
}

/** 原厂的按量付费端点（订阅套餐的额度抵扣价不作为全局定价基准） */
function isNativeSource(provider: RatioConfigProvider, owners: ReadonlySet<string>): boolean {
  return !provider.subscription && owners.has(endpointOwnerOf(provider));
}

/**
 * 按模型 ID 归集候选供应商并排出归属顺序：原厂按量付费端点优先，
 * 其余（托管第三方模型的平台、订阅套餐）按优先级降序、ID 升序。
 * 模型的迭代顺序沿用按优先级遍历供应商时的首次出现顺序，保证输出稳定。
 */
export function rankModelSources<T extends RatioConfigProvider>(
  providers: readonly T[],
): Map<string, T[]> {
  const sources = new Map<string, T[]>();
  for (const provider of sortByPriority(providers)) {
    for (const modelId of Object.keys(provider.models)) {
      const list = sources.get(modelId);
      if (list) list.push(provider);
      else sources.set(modelId, [provider]);
    }
  }
  for (const [modelId, list] of sources) {
    if (list.length < 2) continue;
    const owners = modelOwners(list, modelId);
    if (owners.size === 0) continue;
    list.sort((a, b) => Number(isNativeSource(b, owners)) - Number(isNativeSource(a, owners)));
  }
  return sources;
}

/**
 * 为一组供应商生成 ratio_config：每个可定价模型一条 tiered_expr 表达式；
 * 同名模型跨供应商时按 rankModelSources 的顺序归属首个可定价者；
 * 价目货币缺少汇率的模型跳过并汇总警告。
 */
export function buildRatioConfig(
  providers: readonly RatioConfigProvider[],
  deployment: NewApiDeployment,
  fallbackFx?: Readonly<Record<string, number>>,
): RatioConfigResult {
  const config: NewApiPriceConfig = {
    data: { billing_mode: {}, billing_expr: {} },
    message: '',
    success: true,
  };
  const warnings: string[] = [];
  const skipped = new Map<string, number>();

  for (const [modelId, sources] of rankModelSources(providers)) {
    for (const provider of sources) {
      const result = buildDeploymentBillingExpr(
        provider.models[modelId]?.cost,
        provider.billing ?? {},
        deployment,
        fallbackFx,
      );
      if (result.unknownCurrency) {
        const key = `${provider.id}\u0000${result.unknownCurrency}`;
        skipped.set(key, (skipped.get(key) ?? 0) + 1);
        continue;
      }
      warnings.push(...result.warnings.map((w) => `newapi: ${provider.id}/${modelId}: ${w}`));
      if (result.expr === null) continue;

      config.data.billing_mode[modelId] = 'tiered_expr';
      config.data.billing_expr[modelId] = result.expr;
      const owners = sources.length > 1 ? modelOwners(sources, modelId) : undefined;
      if (owners && owners.size > 0 && !owners.has(endpointOwnerOf(provider))) {
        const others = sources.filter((p) => p !== provider).map((p) => p.id);
        warnings.push(
          `newapi: ${modelId}: priced by hosting provider "${provider.id}" (model owner: ${[...owners].join(', ')}; other candidates: ${others.join(', ')})`,
        );
      }
      break;
    }
  }

  const currencyWarnings = [...skipped.entries()].map(([key, count]) => {
    const [providerId, currency] = key.split('\u0000');
    return `newapi: skipped pricing for ${count} model(s) from "${providerId}" (no exchange rate for ${currency})`;
  });
  return { config, warnings: [...currencyWarnings, ...warnings] };
}
