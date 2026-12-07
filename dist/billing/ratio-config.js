// new-api 倍率同步载荷（/api/ratio_config 形状）：全部模型以 tiered_expr 表达式计费，
// 不含 model_ratio / completion_ratio / cache_ratio / model_price。
// 构建脚本（静态预设）与 Web UI（按部署配置即时生成 / 导出）共用同一生成逻辑。
import { buildDeploymentBillingExpr } from './deployment.js';
function priorityOf(provider) {
    return provider.billing?.priority ?? 0;
}
/** 按优先级降序、ID 升序排列供应商，保证同名模型冲突解析的确定性 */
export function sortByPriority(providers) {
    return [...providers].sort((a, b) => priorityOf(b) - priorityOf(a) || a.id.localeCompare(b.id));
}
function canonicalOwnerOf(model) {
    const id = model?.canonical_model_id;
    const slash = id ? id.indexOf('/') : -1;
    return id && slash > 0 ? id.slice(0, slash).toLowerCase() : undefined;
}
function endpointOwnerOf(provider) {
    return (provider.billing?.owner ?? provider.id).toLowerCase();
}
/**
 * 同名模型的原厂集合：取各候选副本 canonical_model_id 的前缀。
 * 同一厂商的部分端点缺少规范 ID 时，仍可借其他端点的副本认定原厂。
 */
function modelOwners(sources, modelId) {
    const owners = new Set();
    for (const provider of sources) {
        const owner = canonicalOwnerOf(provider.models[modelId]);
        if (owner)
            owners.add(owner);
    }
    return owners;
}
/** 原厂的按量付费端点（订阅套餐的额度抵扣价不作为全局定价基准） */
function isNativeSource(provider, owners) {
    return !provider.subscription && owners.has(endpointOwnerOf(provider));
}
/**
 * 按模型 ID 归集候选供应商并排出归属顺序：原厂按量付费端点优先，
 * 其余（托管第三方模型的平台、订阅套餐）按优先级降序、ID 升序。
 * 模型的迭代顺序沿用按优先级遍历供应商时的首次出现顺序，保证输出稳定。
 */
export function rankModelSources(providers) {
    const sources = new Map();
    for (const provider of sortByPriority(providers)) {
        for (const modelId of Object.keys(provider.models)) {
            const list = sources.get(modelId);
            if (list)
                list.push(provider);
            else
                sources.set(modelId, [provider]);
        }
    }
    for (const [modelId, list] of sources) {
        if (list.length < 2)
            continue;
        const owners = modelOwners(list, modelId);
        if (owners.size === 0)
            continue;
        list.sort((a, b) => Number(isNativeSource(b, owners)) - Number(isNativeSource(a, owners)));
    }
    return sources;
}
/**
 * 为一组供应商生成 ratio_config：每个可定价模型一条 tiered_expr 表达式；
 * 同名模型跨供应商时按 rankModelSources 的顺序归属首个可定价者；
 * 价目货币缺少汇率的模型跳过并汇总警告。
 */
export function buildRatioConfig(providers, deployment, fallbackFx) {
    const config = {
        data: { billing_mode: {}, billing_expr: {} },
        message: '',
        success: true,
    };
    const warnings = [];
    const skipped = new Map();
    for (const [modelId, sources] of rankModelSources(providers)) {
        for (const provider of sources) {
            const result = buildDeploymentBillingExpr(provider.models[modelId]?.cost, provider.billing ?? {}, deployment, fallbackFx);
            if (result.unknownCurrency) {
                const key = `${provider.id}\u0000${result.unknownCurrency}`;
                skipped.set(key, (skipped.get(key) ?? 0) + 1);
                continue;
            }
            warnings.push(...result.warnings.map((w) => `newapi: ${provider.id}/${modelId}: ${w}`));
            if (result.expr === null)
                continue;
            config.data.billing_mode[modelId] = 'tiered_expr';
            config.data.billing_expr[modelId] = result.expr;
            const owners = sources.length > 1 ? modelOwners(sources, modelId) : undefined;
            if (owners && owners.size > 0 && !owners.has(endpointOwnerOf(provider))) {
                const others = sources.filter((p) => p !== provider).map((p) => p.id);
                warnings.push(`newapi: ${modelId}: priced by hosting provider "${provider.id}" (model owner: ${[...owners].join(', ')}; other candidates: ${others.join(', ')})`);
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
//# sourceMappingURL=ratio-config.js.map