// Node 標準の型除去で TypeScript をブラウザー用モジュールにする。追加パッケージは不要。
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const here = new URL('.', import.meta.url);
const src = new URL('src/', here), dist = new URL('dist/', here);
mkdirSync(dist, { recursive: true });
for (const name of readdirSync(src).filter((n) => n.endsWith('.ts'))) {
  // Windows の改行と、型を取り除いた跡の空白（Node の版によっては U+2002）をそろえる。
  const source = readFileSync(new URL(name, src), 'utf8').replace(/\r\n?/g, '\n');
  const js = stripTypeScriptTypes(source)
    .replace(/((?:from|import)\s+['"]\.\/[\w-]+)\.ts(['"])/g, '$1.js$2').replace(/[ \t\u2002]+$/gm, '');
  writeFileSync(new URL(name.replace(/\.ts$/, '.js'), dist), js);
}
// ウェブページ用の 1 ファイル：依存順に並べ、import 行を取り除いたモジュール。
const order = ['types', 'math', 'motion', 'physics', 'deform', 'battle', 'battle-motion', 'battle-beast', 'battle-upright',
  'effects', 'performer', 'renderer', 'puppet', 'fighter', 'voice', 'speech', 'sheet', 'element'];
// 立ち姿と四つんばいは同じ動作名を使うので、それぞれを囲って名前がぶつからないようにする。
const scoped = new Set(['battle-beast', 'battle-upright']);
const names = [];
const body = order.map((name) => {
  const own = [];
  const js = readFileSync(new URL(`${name}.js`, dist), 'utf8')
    .replace(/^import\b[^;]*;\n/gm, '')
    .replace(/^export (?=(?:async )?(?:const|function|class)\s+(\w+))/gm, (_, id) => { own.push(id); return ''; })
    .replace(/^export (?:function|const|class)/gm, (m) => m.slice(7));
  names.push(...own);
  return scoped.has(name) ? `const { ${own.join(', ')} } = (() => {\n${js}\nreturn { ${own.join(', ')} };\n})();` : js;
}).join('\n');
if (/^(import|export)\b/m.test(body)) throw new Error('ugokie.js: an import or export was left over');
const notice = '/*! Ugokie by Suzatei, Claude and OpenAI Codex | AGPL-3.0-only, or a paid license for closed source | https://github.com/jianghuading/WebGL_Skill_Ugokie */';
writeFileSync(new URL('ugokie.js', dist), `${notice}\n${body}\nexport { ${[...new Set(names)].join(', ')} };\n`);
console.log('built engine/dist');
