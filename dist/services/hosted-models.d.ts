import type { NormalizedData, SourceData } from '../types/index.js';
/**
 * 收集原生厂商开放权重模型的第三方托管条目，供 NewAPI 元数据同步使用。
 * 归属依据是 HuggingFace 组织命名空间（如 "deepseek-ai/DeepSeek-V4-Pro-0813"），
 * 命名空间之外的同名 ID（如 "deepseek-v4-pro-0813"）不区分大小写地共享该归属。
 * 已由原生供应商发布的 ID 不收集；条目不含价格，因为托管价不是厂商的官方价。
 */
export declare function collectHostedModels(source: SourceData, published: NormalizedData, hfOrgOwners: ReadonlyMap<string, string>): NormalizedData;
//# sourceMappingURL=hosted-models.d.ts.map