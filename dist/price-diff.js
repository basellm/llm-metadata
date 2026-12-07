#!/usr/bin/env node
/**
 * NewAPI 输出对比脚本（npm run price-diff -- <base> <head>）。
 *
 * 比较两个 dist/api/newapi 目录中的聚合价格（ratio_config-v1-base.json 的 billing_expr）
 * 与模型厂商归属（models.json 的 vendor_name），以 Markdown 输出新增、移除、
 * 表达式变化与归属变化，供评审确认一次改动实际影响了哪些价格。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const MAX_LISTED = 100;
/** 读取 NewAPI 输出目录；文件缺失或结构不符时抛错，避免把读取失败当成“无变化” */
export function readSnapshot(dir) {
    const read = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
    const ratio = read('ratio_config-v1-base.json');
    const models = read('models.json');
    const exprs = ratio.data?.billing_expr;
    if (typeof exprs !== 'object' || exprs === null || !Array.isArray(models.data)) {
        throw new Error(`${dir}: not a NewAPI output directory`);
    }
    const vendors = {};
    for (const model of models.data) {
        vendors[model.model_name] = model.vendor_name;
    }
    return { exprs: exprs, vendors };
}
export function diffSnapshots(base, head) {
    const sorted = (ids) => [...ids].sort((a, b) => a.localeCompare(b));
    const changes = (before, after) => sorted(Object.keys(after))
        .filter((model) => model in before && before[model] !== after[model])
        .map((model) => ({ model, before: before[model], after: after[model] }));
    return {
        added: sorted(Object.keys(head.exprs).filter((model) => !(model in base.exprs))),
        removed: sorted(Object.keys(base.exprs).filter((model) => !(model in head.exprs))),
        changed: changes(base.exprs, head.exprs),
        vendorChanged: changes(base.vendors, head.vendors),
    };
}
/** 行内代码：数据来自 PR，换行压成空格，分隔符长于内容中最长的反引号串，内容无法跳出代码段 */
function code(text) {
    const flat = text.replace(/\s+/g, ' ');
    const longest = Math.max(0, ...(flat.match(/`+/g) ?? []).map((run) => run.length));
    const fence = '`'.repeat(longest + 1);
    return `${fence} ${flat} ${fence}`;
}
function section(title, items, line) {
    if (items.length === 0)
        return [];
    const listed = items.slice(0, MAX_LISTED).map(line);
    const rest = items.length - listed.length;
    return [
        `#### ${title} (${items.length})`,
        '',
        ...listed,
        ...(rest > 0 ? [`- … ${rest} more`] : []),
        '',
    ];
}
export function formatMarkdown(diff) {
    const total = diff.added.length + diff.removed.length + diff.changed.length + diff.vendorChanged.length;
    if (total === 0)
        return '### NewAPI pricing diff\n\nNo pricing or vendor changes.\n';
    return [
        '### NewAPI pricing diff',
        '',
        ...section('Added', diff.added, (model) => `- ${code(model)}`),
        ...section('Removed', diff.removed, (model) => `- ${code(model)}`),
        ...section('Expression changed', diff.changed, ({ model, before, after }) => `- ${code(model)}\n  - before: ${code(before)}\n  - after: ${code(after)}`),
        ...section('Vendor changed', diff.vendorChanged, ({ model, before, after }) => `- ${code(model)}: ${code(before)} → ${code(after)}`),
    ].join('\n');
}
function main() {
    const [base, head] = process.argv.slice(2);
    if (!base || !head) {
        console.error('Usage: price-diff <base newapi dir> <head newapi dir>');
        process.exit(1);
    }
    process.stdout.write(formatMarkdown(diffSnapshots(readSnapshot(base), readSnapshot(head))));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        main();
    }
    catch (error) {
        console.error('Price diff failed:', error);
        process.exit(1);
    }
}
//# sourceMappingURL=price-diff.js.map