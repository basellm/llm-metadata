#!/usr/bin/env node
/**
 * NewAPI 输出对比脚本（npm run price-diff -- <base> <head>）。
 *
 * 比较两个 dist/api/newapi 目录中的聚合价格（ratio_config-v1-base.json 的 billing_expr）
 * 与模型厂商归属（models.json 的 vendor_name），以 Markdown 输出新增、移除、
 * 表达式变化与归属变化，供评审确认一次改动实际影响了哪些价格。
 */
export interface NewApiSnapshot {
    /** 模型 → 计费表达式 */
    exprs: Record<string, string>;
    /** 模型 → 厂商名称 */
    vendors: Record<string, string>;
}
export interface PriceDiff {
    added: string[];
    removed: string[];
    changed: {
        model: string;
        before: string;
        after: string;
    }[];
    vendorChanged: {
        model: string;
        before: string;
        after: string;
    }[];
}
/** 读取 NewAPI 输出目录；文件缺失或结构不符时抛错，避免把读取失败当成“无变化” */
export declare function readSnapshot(dir: string): NewApiSnapshot;
export declare function diffSnapshots(base: NewApiSnapshot, head: NewApiSnapshot): PriceDiff;
export declare function formatMarkdown(diff: PriceDiff): string;
//# sourceMappingURL=price-diff.d.ts.map