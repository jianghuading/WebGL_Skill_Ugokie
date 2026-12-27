// リグ、画像、背景、音声、エンジンを埋め込んで、オフライン用の会話サンプルを作る。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const here = new URL('.', import.meta.url);
const read = name => readFileSync(new URL(name, here), 'utf8');
const data = (name, type) => 'data:' + type + ';base64,' + readFileSync(new URL(name, here)).toString('base64');
const rig = JSON.parse(read('rig.json'));
for (const part of rig.parts) part.file = data(part.file, 'image/webp');
const css = read('avg.css').replace('twilight.png', data('twilight.png', 'image/png'));
const code = read('avg.js')
  .replace(/^import .*?;/, '')
  .replace(/\.\/(?:voice\/\d+|lanterns-at-dusk)\.mp3/g, file => data(file, 'audio/mpeg'))
  .replace("'./rig.json'", () => JSON.stringify(rig).replaceAll('<', '\\u003c'));
const html = read('avg.html')
  .replace('<link rel="stylesheet" href="avg.css">', () => '<style>' + css + '</style>')
  .replace('<script type="module" src="avg.js"></script>', () =>
    '<script type="module">\n' + read('../../engine/dist/ugokie.js') + '\n{\n' + code + '\n}\n</script>');
mkdirSync(new URL('../../out/', here), { recursive: true });
writeFileSync(new URL('../../out/enjaku-avg.html', here), html);
console.log('built out/enjaku-avg.html');
