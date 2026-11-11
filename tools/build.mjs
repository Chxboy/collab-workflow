// 自足包组装入口：组装插件包后，同步仓库级 marketplace 元数据。
// 背景：marketplace.json 的 version 曾滞后于 package.json（0.3.1 vs 0.3.2），
// 而 GitHub 源安装读的是 marketplace 元数据，会显示/解析成旧版本。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../plugins/collab-workflow/scripts/build-package.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'plugins/collab-workflow/package.json'), 'utf8'));
const marketplaceFile = path.join(root, 'marketplace.json');
const market = JSON.parse(fs.readFileSync(marketplaceFile, 'utf8'));
let changed = false;
for (const entry of market.plugins ?? []) {
  if (entry.name === pkg.name && entry.version !== pkg.version) {
    entry.version = pkg.version;
    changed = true;
  }
}
if (changed) fs.writeFileSync(marketplaceFile, JSON.stringify(market, null, 2) + '\n');
console.log(JSON.stringify({ action: 'marketplace-sync', version: pkg.version, changed }));
