import type { Model, NormalizedData, Provider, SourceData } from '../types/index.js';
import { buildModelTags } from '../utils/format-utils.js';

/** 至少这么多家上游供应商列出同一 ID，才视为通用发布名（排除托管商自定义的变体名） */
const MIN_HOSTS = 3;
/** 至少这么多家上游供应商以厂商 HuggingFace 组织命名空间列出，才归属该厂商（排除第三方微调） */
const MIN_ORG_LISTINGS = 2;

/** 与托管方无关的模型属性；名称、描述、状态、价格由托管方决定，不取用 */
const METADATA_KEYS = [
  'family',
  'reasoning',
  'tool_call',
  'structured_output',
  'attachment',
  'temperature',
  'knowledge',
  'release_date',
  'open_weights',
  'modalities',
  'limit',
] as const satisfies readonly (keyof Model)[];

interface Listing {
  hostId: string;
  model: Model;
}

function metadataOf(id: string, model: Model): Model {
  const picked: Model = { id, name: id };
  for (const key of METADATA_KEYS) {
    if (model[key] !== undefined) Object.assign(picked, { [key]: structuredClone(model[key]) });
  }
  return picked;
}

/** 取标签组合出现最多的托管条目（并列时取托管方 ID 最小者），屏蔽个别托管方的错误数据 */
function representative(id: string, listings: Listing[]): Model {
  const groups = new Map<string, { count: number; model: Model }>();
  for (const { model } of [...listings].sort((a, b) => a.hostId.localeCompare(b.hostId))) {
    const candidate = metadataOf(id, model);
    const key = buildModelTags(candidate).join(',');
    const group = groups.get(key);
    if (group) group.count++;
    else groups.set(key, { count: 1, model: candidate });
  }
  let best: { count: number; model: Model } | undefined;
  for (const group of groups.values()) {
    if (!best || group.count > best.count) best = group;
  }
  return best!.model;
}

/**
 * 收集原生厂商开放权重模型的第三方托管条目，供 NewAPI 元数据同步使用。
 * 归属依据是 HuggingFace 组织命名空间（如 "deepseek-ai/DeepSeek-V4-Pro-0813"），
 * 命名空间之外的同名 ID（如 "deepseek-v4-pro-0813"）不区分大小写地共享该归属。
 * 已由原生供应商发布的 ID 不收集；条目不含价格，因为托管价不是厂商的官方价。
 */
export function collectHostedModels(
  source: SourceData,
  published: NormalizedData,
  hfOrgOwners: ReadonlyMap<string, string>,
): NormalizedData {
  const publishedIds = new Set(
    Object.values(published.providers).flatMap((provider) => Object.keys(provider.models)),
  );
  const listings = new Map<string, Listing[]>();
  const orgHosts = new Map<string, Map<string, Set<string>>>();

  for (const [hostId, host] of Object.entries(source)) {
    for (const [modelId, model] of Object.entries(host.models ?? {})) {
      const slash = modelId.lastIndexOf('/');
      const id = modelId.slice(slash + 1);
      if (!id) continue;
      const entries = listings.get(id);
      if (entries) entries.push({ hostId, model });
      else listings.set(id, [{ hostId, model }]);

      const owner = slash > 0 ? hfOrgOwners.get(modelId.slice(0, slash).toLowerCase()) : undefined;
      if (owner === undefined) continue;
      const key = id.toLowerCase();
      let owners = orgHosts.get(key);
      if (!owners) orgHosts.set(key, (owners = new Map()));
      let hosts = owners.get(owner);
      if (!hosts) owners.set(owner, (hosts = new Set()));
      hosts.add(hostId);
    }
  }

  const providers: Record<string, Provider> = {};
  for (const [id, entries] of [...listings].sort(([a], [b]) => a.localeCompare(b))) {
    if (publishedIds.has(id) || new Set(entries.map((e) => e.hostId)).size < MIN_HOSTS) continue;
    if (entries.filter((e) => e.model.open_weights === true).length * 2 <= entries.length) continue;

    const owners = [...(orgHosts.get(id.toLowerCase()) ?? [])].filter(
      ([, hosts]) => hosts.size >= MIN_ORG_LISTINGS,
    );
    if (owners.length !== 1) continue;
    const [ownerId] = owners[0]!;
    const vendor = published.providers[ownerId];
    if (!vendor) continue;

    providers[ownerId] ??= { ...vendor, models: {} };
    providers[ownerId].models[id] = representative(id, entries);
  }
  return { providers };
}
