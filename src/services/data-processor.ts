import type {
  I18nOverrideEntity,
  Model,
  ModelKey,
  NormalizedData,
  OverrideConfig,
  PolicyConfig,
  Provider,
  SourceData,
} from '../types/index.js';
import type { I18nService } from './i18n-service.js';
import { deepMerge } from '../utils/object-utils.js';

/** 本地化结果：数据集 + 仍回退为英文的模型描述原文（每个模型一项，可重复） */
export interface LocalizedDataset {
  data: NormalizedData;
  untranslated: string[];
}

/** 数据处理服务 */
export class DataProcessor {
  constructor(private readonly i18n: I18nService) {}

  /** 创建模型键 */
  private createModelKey(providerId: string, modelId: string): ModelKey {
    return `${providerId}/${modelId}` as ModelKey;
  }

  /** 按 locale 生成默认描述（fallback 到英文模板） */
  private generateDefaultDescription(modelName: string, providerId: string, locale = 'en'): string {
    const tpl =
      this.i18n.getApiMessages(locale).defaults?.model_description ||
      this.i18n.getApiMessages('en').defaults?.model_description ||
      '${modelName} is an AI model provided by ${providerId}.';
    return tpl.replace('${modelName}', modelName).replace('${providerId}', providerId);
  }

  /** 检查是否允许自动更新 */
  shouldAutoUpdate(policy: PolicyConfig, providerId: string, modelId: string): boolean {
    const modelKey = this.createModelKey(providerId, modelId);
    const modelPolicy = policy.models?.[modelKey]?.auto;
    const providerPolicy = policy.providers?.[providerId]?.auto;

    // 优先级: 模型 > 提供商 > 默认(true)
    if (typeof modelPolicy === 'boolean') return modelPolicy;
    if (typeof providerPolicy === 'boolean') return providerPolicy;
    return true;
  }

  /**
   * 应用模型级覆写。默认深合并；但覆写的 cost 声明了结算货币时整体替换成本对象：
   * 货币切换意味着每个价格都换了单位，深合并会让上游其他货币的数值（如未固定的 cache_read）残留。
   */
  private applyModelOverride(model: Model, override?: Partial<Model>): Model {
    if (!override) return model;
    const merged = deepMerge(model, override);
    if (override.cost?.currency) merged.cost = override.cost;
    return merged;
  }

  /** 应用 i18n 覆写的英文文案（其它语言在本地化阶段切换） */
  private applyEnglishI18n(model: Model, i18nModel?: I18nOverrideEntity): Model {
    if (!i18nModel) return model;
    return {
      ...model,
      ...(i18nModel.name?.en ? { name: i18nModel.name.en } : {}),
      ...(i18nModel.description?.en ? { description: i18nModel.description.en } : {}),
    };
  }

  /** 处理单个模型数据 */
  private processModel(
    modelData: Model,
    modelId: string,
    providerId: string,
    overrides: OverrideConfig,
  ): Model {
    const modelKey = this.createModelKey(providerId, modelId);
    let processed = { ...modelData };

    // 确保每个模型都有描述
    if (!processed.description) {
      processed.description = this.generateDefaultDescription(
        processed.name || modelId,
        providerId,
      );
    }

    processed = this.applyModelOverride(processed, overrides.models?.[modelKey]);
    return this.applyEnglishI18n(processed, overrides.i18n?.models?.[modelKey]);
  }

  /** 处理单个提供商数据 */
  private processProvider(
    provider: Provider,
    providerId: string,
    overrides: OverrideConfig,
    sourceProviderIds: Set<string>,
  ): Provider {
    // 应用提供商级覆写
    const providerOverride = overrides.providers?.[providerId];
    let processed = providerOverride ? deepMerge(provider, providerOverride) : provider;

    // 添加图标URL（如果来自源数据）
    if (sourceProviderIds.has(providerId)) {
      processed = deepMerge(processed, {
        iconURL: `https://models.dev/logos/${providerId}.svg`,
      });
    }

    // 处理所有模型
    const processedModels: Record<string, Model> = {};
    for (const [modelId, modelData] of Object.entries(provider.models || {})) {
      processedModels[modelId] = this.processModel(modelData, modelId, providerId, overrides);
    }

    // 注入上游未收录的新增模型；上游一旦收录同 ID 模型即以上游为准。
    // 别名以同供应商上游模型处理后的条目为底，价格随上游变化而不复制
    for (const [modelKey, { aliasOf, ...addition }] of Object.entries(overrides.additions || {})) {
      const [provId, modId] = modelKey.split('/') as [string, string];
      if (provId !== providerId || processedModels[modId]) continue;

      let created: Model;
      if (aliasOf !== undefined) {
        if (!Object.hasOwn(provider.models || {}, aliasOf)) continue;
        created = { ...structuredClone(processedModels[aliasOf]!), id: modId };
      } else {
        const baseName = addition.name || modId;
        created = {
          id: modId,
          name: baseName,
          description: this.generateDefaultDescription(baseName, providerId),
        };
      }
      processedModels[modId] = this.applyEnglishI18n(
        this.applyModelOverride(created, addition),
        overrides.i18n?.models?.[modelKey as ModelKey],
      );
    }

    return {
      ...processed,
      models: processedModels,
    };
  }

  /** 将源数据转换为规范化格式 */
  mapSourceToNormalized(source: SourceData): NormalizedData {
    return { providers: source };
  }

  /** 注入手动添加的提供商 */
  injectManualProviders(normalized: NormalizedData, overrides: OverrideConfig): NormalizedData {
    const result = { ...normalized };

    for (const [providerId, providerOverride] of Object.entries(overrides.providers || {})) {
      if (!result.providers[providerId]) {
        const baseProvider: Provider = {
          id: providerId,
          models: {},
          ...providerOverride,
        };
        result.providers[providerId] = baseProvider;
      }
    }

    // 新增模型引用了上游没有的 provider 时注入占位提供商
    for (const modelKey of Object.keys(overrides.additions || {})) {
      const [provId] = modelKey.split('/') as [string, string];
      if (!result.providers[provId]) {
        result.providers[provId] = {
          id: provId,
          models: {},
        } as Provider;
      }
    }

    return result;
  }

  /**
   * 覆写与新增相对上游的失配：新增模型已被 models.dev 收录（不再生效，应删除），
   * 别名指向 models.dev 未收录的模型（不再生效），
   * 覆写指向 models.dev 未收录的模型（不再生效，仍在售时应改为新增）。
   */
  coverageWarnings(source: SourceData, overrides: OverrideConfig): string[] {
    const listed = (key: string): boolean => {
      const [providerId, modelId] = key.split('/') as [string, string];
      return Object.hasOwn(source[providerId]?.models ?? {}, modelId);
    };
    const additions = Object.entries(overrides.additions ?? {});
    return [
      ...additions
        .filter(([key]) => listed(key))
        .map(
          ([key]) =>
            `additions: ${key}: models.dev now lists this model, so the addition is ignored; delete data/additions/models/${key}.json`,
        ),
      ...additions
        .filter(
          ([key, { aliasOf }]) =>
            aliasOf !== undefined && !listed(`${key.split('/')[0]}/${aliasOf}`),
        )
        .map(
          ([key, { aliasOf }]) =>
            `additions: ${key}: aliasOf "${aliasOf}" isn't a model models.dev lists for this provider, so the addition is ignored`,
        ),
      ...Object.keys(overrides.models ?? {})
        .filter((key) => !listed(key))
        .map(
          (key) =>
            `overrides: ${key}: models.dev doesn't list this model, so the override is ignored; move it to data/additions/models/ if the model is still offered`,
        ),
    ];
  }

  /** 处理所有数据 */
  processAllData(
    normalized: NormalizedData,
    overrides: OverrideConfig,
    sourceProviderIds: Set<string>,
  ): NormalizedData {
    const processed: Record<string, Provider> = {};

    for (const [providerId, provider] of Object.entries(normalized.providers)) {
      processed[providerId] = this.processProvider(
        provider,
        providerId,
        overrides,
        sourceProviderIds,
      );
    }

    return { providers: processed };
  }

  /**
   * 根据 locale 应用 i18n 文案到标准化数据（返回新对象）。
   * 模型描述的解析顺序：人工覆写（data/overrides/i18n）→ 翻译记忆（i18n/descriptions）
   * → 默认描述模板 → 保留英文（计入 untranslated）。
   */
  localizeNormalizedData(
    data: NormalizedData,
    overrides: OverrideConfig,
    locale: string,
  ): LocalizedDataset {
    const localizedProviders: Record<string, Provider> = {};
    const translations = this.i18n.getDescriptionTranslations(locale);
    const untranslated: string[] = [];

    for (const [providerId, provider] of Object.entries(data.providers)) {
      const provI18n: I18nOverrideEntity | undefined = overrides.i18n?.providers?.[providerId];
      const name = provI18n?.name?.[locale] ?? provider.name;
      const description = provI18n?.description?.[locale] ?? provider.description;

      const localizedModels: Record<string, Model> = {};
      for (const [modelId, model] of Object.entries(provider.models || {})) {
        const key = this.createModelKey(providerId, modelId);
        const modI18n: I18nOverrideEntity | undefined = overrides.i18n?.models?.[key];
        const newModel: Model = { ...model };
        const modelName = modI18n?.name?.[locale];
        if (modelName !== undefined) newModel.name = modelName;

        const overrideDesc = modI18n?.description?.[locale];
        const source = model.description;
        if (overrideDesc !== undefined) {
          newModel.description = overrideDesc;
        } else if (source && translations[source] !== undefined) {
          newModel.description = translations[source];
        } else if (locale !== 'en' && source) {
          // 若原描述等于英文默认描述（以处理阶段的英文名生成），则替换为对应语言模板
          if (source === this.generateDefaultDescription(model.name || modelId, providerId)) {
            newModel.description = this.generateDefaultDescription(
              newModel.name || modelId,
              providerId,
              locale,
            );
          } else {
            untranslated.push(source);
          }
        }

        localizedModels[modelId] = newModel;
      }

      localizedProviders[providerId] = {
        ...provider,
        ...(name ? { name } : {}),
        ...(description ? { description } : {}),
        models: localizedModels,
      };
    }

    return { data: { providers: localizedProviders }, untranslated };
  }
}
