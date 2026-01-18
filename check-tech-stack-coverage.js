const rules = require('./src/shared/config/rules.json');
const alias = require('./src/shared/config/signal-alias-map.json');

const ruleIds = rules.rules.map(r => r.id);
const ruleNames = rules.rules.map(r => r.signal.name);
const aliasKeys = Object.keys(alias);

console.log('=== 当前规则列表（共 ' + ruleIds.length + ' 个）===');
ruleIds.forEach((id, i) => {
  console.log(`  ${i + 1}. ${id} -> ${ruleNames[i]}`);
});

console.log('\n=== 别名映射中存在但规则中缺失的技术栈 ===');
const ruleNameLower = ruleNames.map(n => n.toLowerCase());

aliasKeys.forEach(key => {
  const aliasValue = alias[key];
  const keyLower = key.toLowerCase();
  const aliasLower = aliasValue.toLowerCase();

  // 检查是否有对应的规则
  const hasRule = ruleIds.includes(keyLower) ||
                  ruleNameLower.includes(aliasLower) ||
                  ruleIds.some(rid => aliasLower.includes(rid));

  if (!hasRule) {
    console.log(`  - ${key} -> ${aliasValue}`);
  }
});

// 分类分析
console.log('\n=== 分类分析 ===');

// 前端框架
console.log('\n前端框架：');
console.log('  ✓ React');
console.log('  ✓ Vue');
console.log('  ✓ Nuxt (Vue框架)');
console.log('  ✓ Next.js (React框架)');
console.log('  ✗ Angular (别名存在，无规则)');
console.log('  ✗ Svelte (无)');

// 状态管理
console.log('\n状态管理：');
console.log('  ✓ Pinia (Vue)');
console.log('  ✗ Redux (无)');
console.log('  ✗ MobX (无)');
console.log('  ✗ Zustand (无)');
console.log('  ✗ Vuex (Vue，无)');

// 路由
console.log('\n路由：');
console.log('  ✓ Vue Router');
console.log('  ✗ React Router (无)');
console.log('  ✗ Angular Router (无)');

// 后端框架 (Node.js)
console.log('\n后端框架 (Node.js)：');
console.log('  ✗ Express (别名存在，无规则)');
console.log('  ✗ NestJS (别名存在，无规则)');
console.log('  ✗ Koa (无)');
console.log('  ✗ Fastify (无)');
console.log('  ✗ Hono (无)');

// Python Web框架
console.log('\nPython Web框架：');
console.log('  ✓ Python');
console.log('  ✗ Django (别名存在，无规则)');
console.log('  ✗ Flask (别名存在，无规则)');
console.log('  ✗ FastAPI (别名存在，无规则)');

// 构建工具
console.log('\n构建工具：');
console.log('  ✓ Vite');
console.log('  ✗ Webpack (别名存在，无规则)');
console.log('  ✗ esbuild (别名存在，无规则)');
console.log('  ✗ Rollup (无)');
console.log('  ✗ Parcel (无)');

// 数据库
console.log('\n数据库：');
console.log('  ✗ PostgreSQL (别名存在，无规则)');
console.log('  ✗ MySQL (别名存在，无规则)');
console.log('  ✗ MongoDB (别名存在，无规则)');
console.log('  ✗ Redis (别名存在，无规则)');
console.log('  ✗ SQLite (无)');

// 部署工具
console.log('\n部署工具：');
console.log('  ✓ Docker');
console.log('  ✗ Kubernetes (别名存在，无规则)');

// 移动端
console.log('\n移动端框架：');
console.log('  ✗ React Native (无)');
console.log('  ✗ Flutter (无)');
console.log('  ✗ Ionic (无)');

