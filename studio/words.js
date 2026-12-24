// 画面の文字。英語が既定で、日本語のブラウザーか ?lang=ja なら日本語になる。
const EN = {
  title: 'Ugokie Studio', stage: 'Character. Click for another action', loading: 'Loading the character…',
  actions: 'Actions', background: 'Background', expression: 'Expression', options: 'Options',
  physics: 'Hair and cloth swing', blink: 'Blink automatically', mic: 'Lip sync from the microphone (sound stays on this page)',
  wire: 'Show mesh', reset: 'Reset view', shot: 'Save picture', sheet: 'Sprite sheets for games',
  sheetHint: 'Transparent PNG sheet and frame data (JSON).', clip: 'Action', height: 'Height', fps: 'Frames per second', export: 'Export',
  check: 'For checking: manual values', manual: 'Stop acting, set by hand', pose: 'Arms', layers: 'Layers',
  light: 'Light', dark: 'Dark', checks: 'Checkerboard', exporting: 'Exporting…',
  exportFailed: 'Export failed: ', loadFailed: 'Cannot load the character: ', sameSite: 'only character files from this site can be loaded',
  noMic: 'The microphone is not available. Check the browser permission.',
  neutral: 'Neutral', happy: 'Happy', surprised: 'Surprised', sad: 'Sad', angry: 'Angry', sleepy: 'Sleepy', wink: 'Wink',
  idle: 'Rest', wave: 'Wave', bow: 'Bow', laugh: 'Laugh', tilt: 'Tilt head', hold: 'Hold',
  headX: 'Head turn', headY: 'Head nod', headZ: 'Head tilt', bodyX: 'Body shift', bodyZ: 'Body lean', breath: 'Breath',
  eyeL: 'Left eye', eyeR: 'Right eye', gazeX: 'Gaze across', gazeY: 'Gaze up/down', smileEyes: 'Smiling eyes',
  browY: 'Brow height', browAngle: 'Brow angle', mouthOpen: 'Mouth open', mouthForm: 'Mouth corners', armL: 'Left arm', armR: 'Right arm',
  forearm: 'Waving arm', hand: 'Waving hand', bowing: 'Bow', hop: 'Hop', lift: 'Held object',
};
const JA = {
  title: 'Ugokie スタジオ', stage: 'キャラクター。クリックで別の動作', loading: '読み込み中…',
  actions: '動作', background: '背景', expression: '表情', options: 'オプション',
  physics: '髪と布の揺れ', blink: '自動まばたき', mic: 'マイクで口を動かす（音声はこのページ内だけで処理）',
  wire: 'メッシュを表示', reset: '表示を戻す', shot: '画像を保存', sheet: 'ゲーム用スプライトシート',
  sheetHint: '透明な PNG シートとフレーム情報（JSON）。', clip: '動作', height: '高さ', fps: '毎秒フレーム数', export: '書き出す',
  check: '確認用：手動で調整', manual: '動作を止めて手動で調整', pose: '腕', layers: 'レイヤー',
  light: '明るい', dark: '暗い', checks: '市松模様', exporting: '書き出し中…',
  exportFailed: '書き出せませんでした：', loadFailed: 'キャラクターを読み込めません：', sameSite: 'このサイトのキャラクターファイルだけ読み込めます',
  noMic: 'マイクを使えません。ブラウザーの許可を確認してください。',
  neutral: '普通', happy: 'うれしい', surprised: '驚き', sad: '悲しい', angry: '怒り', sleepy: '眠い', wink: 'ウインク',
  idle: '待機', wave: '手を振る', bow: 'おじぎ', laugh: '笑う', tilt: '首をかしげる', hold: '物を持つ',
  headX: '顔の向き', headY: 'うなずき', headZ: '首の傾き', bodyX: '体の移動', bodyZ: '体の傾き', breath: '呼吸',
  eyeL: '左目', eyeR: '右目', gazeX: '視線 左右', gazeY: '視線 上下', smileEyes: '笑い目',
  browY: '眉の高さ', browAngle: '眉の角度', mouthOpen: '口の開き', mouthForm: '口角', armL: '左腕', armR: '右腕',
  forearm: '振る前腕', hand: '振る手首', bowing: 'おじぎ', hop: '跳ねる', lift: '持ち物',
};
const lang = new URLSearchParams(location.search).get('lang') ?? navigator.language;
const words = lang.startsWith('ja') ? JA : EN;
export const say = (key) => words[key] ?? key;

export function translatePage() {
  document.documentElement.lang = words === JA ? 'ja' : 'en';
  document.title = say('title');
  for (const el of document.querySelectorAll('[data-say]')) el.textContent = say(el.dataset.say);
  for (const el of document.querySelectorAll('[data-label]')) el.setAttribute('aria-label', say(el.dataset.label));
}
