// Node 標準の型除去で TypeScript をブラウザー用モジュールにする。追加パッケージは不要。
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const here = new URL('.', import.meta.url);
const src = new URL('src/', here), dist = new URL('dist/', here);
mkdirSync(dist, { recursive: true });
for (const name of readdirSync(src).filter((n) => n.endsWith('.ts'))) {
  const js = stripTypeScriptTypes(readFileSync(new URL(name, src), 'utf8'))
    .replace(/(from\s+['"]\.\/[\w-]+)\.ts(['"])/g, '$1.js$2').replace(/[ \t]+$/gm, '');
  writeFileSync(new URL(name.replace(/\.ts$/, '.js'), dist), js);
}
// ウェブページ用の 1 ファイル：依存順に並べ、import 行を取り除いたモジュール。
const order = ['types', 'math', 'motion', 'physics', 'deform', 'renderer', 'puppet', 'voice', 'sheet', 'element'];
const names = [];
const body = order.map((name) => readFileSync(new URL(`${name}.js`, dist), 'utf8')
  .replace(/^import\b[^;]*;\n/gm, '')
  .replace(/^export (?=(?:async )?(?:const|function|class)\s+(\w+))/gm, (_, id) => { names.push(id); return ''; })
  .replace(/^export (?:function|const|class)/gm, (m) => m.slice(7))).join('\n');
if (/^(import|export)\b/m.test(body)) throw new Error('ugokie.js: an import or export was left over');
const notice = '/*! Ugokie by Suzatei and Claude | AGPL-3.0-only, or a paid license for closed source | https://github.com/jianghuading/WebGL_Skill_Ugokie */';
writeFileSync(new URL('ugokie.js', dist), `${notice}\n${body}\nexport { ${[...new Set(names)].join(', ')} };\n`);
console.log('built engine/dist');
