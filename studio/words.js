// 既定は英語。?lang=ja、?lang=zh、?lang=en で切り替えられる。
const EN = {
  talk: 'Talk', delight: 'Cheer', protest: 'Protest', smile: 'Smile', mouthWidth: 'Lip width',
  title: 'Ugokie Studio', stage: 'Character. Click for another action', loading: 'Loading the character…',
  actions: 'Actions', background: 'Background', expression: 'Expression', options: 'Options',
  physics: 'Hair and cloth swing', blink: 'Blink automatically', mic: 'Lip sync from the microphone (sound stays on this page)',
  wire: 'Show mesh', reset: 'Reset view', shot: 'Save picture', sheet: 'Sprite sheets for games',
  sheetHint: 'Transparent PNG sheet and frame data (JSON).', clip: 'Action', height: 'Height', fps: 'Frames per second', export: 'Export',
  check: 'For checking: manual values', manual: 'Stop acting, set by hand', pose: 'Arms', layers: 'Layers',
  light: 'Light', dark: 'Dark', checks: 'Checkerboard', exporting: 'Exporting…',
  frames: 'frames', tooLarge: 'The sheet exceeds 8192 × 8192. Reduce the height or frame rate.',
  cancel: 'Cancel', cancelled: 'Export cancelled.', saved: 'Export complete. Download missing files below.',
  exportFailed: 'Export failed: ', loadFailed: 'Cannot load the character: ', sameSite: 'only character files from this site can be loaded',
  noMic: 'The microphone is not available. Check the browser permission.',
  neutral: 'Neutral', happy: 'Happy', surprised: 'Surprised', sad: 'Sad', angry: 'Angry', sleepy: 'Sleepy', wink: 'Wink',
  idle: 'Rest', wave: 'Wave', bow: 'Bow', laugh: 'Laugh', tilt: 'Tilt head', hold: 'Hold',
  headX: 'Head turn', headY: 'Head nod', headZ: 'Head tilt', bodyX: 'Body shift', bodyZ: 'Body lean', breath: 'Breath',
  eyeL: 'Left eye', eyeR: 'Right eye', gazeX: 'Gaze across', gazeY: 'Gaze up/down', smileEyes: 'Smiling eyes',
  browY: 'Brow height', browAngle: 'Brow angle', mouthOpen: 'Mouth open', mouthForm: 'Mouth corners', armL: 'Left arm', armR: 'Right arm',
  forearm: 'Waving arm', hand: 'Waving hand', bowing: 'Bow', hop: 'Hop', lift: 'Held object',
  walk: 'Walk', run: 'Run', attack1: 'Attack 1', attack2: 'Attack 2', superattack: 'Super attack', cast: 'Cast', sing: 'Chant', hurt: 'Hurt', stun: 'Stunned',
  death: 'Death', death1: 'Death 2', death2: 'Death 3', zzz: 'Sleep', zzzzz: 'Deep sleep',
};
const JA = {
  talk: '会話', delight: '喜ぶ', protest: '怒る', smile: '微笑み', mouthWidth: '口幅',
  title: 'Ugokie スタジオ', stage: 'キャラクター。クリックで別の動作', loading: '読み込み中…',
  actions: '動作', background: '背景', expression: '表情', options: 'オプション',
  physics: '髪と布の揺れ', blink: '自動まばたき', mic: 'マイクで口を動かす（音声はこのページ内だけで処理）',
  wire: 'メッシュを表示', reset: '表示を戻す', shot: '画像を保存', sheet: 'ゲーム用スプライトシート',
  sheetHint: '透明な PNG シートとフレーム情報（JSON）。', clip: '動作', height: '高さ', fps: '毎秒フレーム数', export: '書き出す',
  check: '確認用：手動で調整', manual: '動作を止めて手動で調整', pose: '腕', layers: 'レイヤー',
  light: '明るい', dark: '暗い', checks: '市松模様', exporting: '書き出し中…',
  frames: 'コマ', tooLarge: '8192 × 8192 を超えます。高さか毎秒フレーム数を下げてください。',
  cancel: '中止', cancelled: '書き出しを中止しました。', saved: '書き出しました。保存できなかったファイルは下からダウンロードできます。',
  exportFailed: '書き出せませんでした：', loadFailed: 'キャラクターを読み込めません：', sameSite: 'このサイトのキャラクターファイルだけ読み込めます',
  noMic: 'マイクを使えません。ブラウザーの許可を確認してください。',
  neutral: '普通', happy: 'うれしい', surprised: '驚き', sad: '悲しい', angry: '怒り', sleepy: '眠い', wink: 'ウインク',
  idle: '待機', wave: '手を振る', bow: 'おじぎ', laugh: '笑う', tilt: '首をかしげる', hold: '物を持つ',
  headX: '顔の向き', headY: 'うなずき', headZ: '首の傾き', bodyX: '体の移動', bodyZ: '体の傾き', breath: '呼吸',
  eyeL: '左目', eyeR: '右目', gazeX: '視線 左右', gazeY: '視線 上下', smileEyes: '笑い目',
  browY: '眉の高さ', browAngle: '眉の角度', mouthOpen: '口の開き', mouthForm: '口角', armL: '左腕', armR: '右腕',
  forearm: '振る前腕', hand: '振る手首', bowing: 'おじぎ', hop: '跳ねる', lift: '持ち物',
  walk: '歩く', run: '走る', attack1: '攻撃 1', attack2: '攻撃 2', superattack: '必殺', cast: '術を放つ', sing: '詠唱', hurt: '被弾', stun: '気絶',
  death: '倒れる', death1: '倒れる 2', death2: '倒れる 3', zzz: '眠る', zzzzz: '熟睡',
};
const ZH = {
  talk: '交谈', delight: '雀跃', protest: '生气', smile: '微笑', mouthWidth: '嘴巴宽度',
  title: 'Ugokie 工作室', stage: '角色预览，点击切换动作', loading: '正在加载角色…',
  actions: '动作', background: '背景', expression: '表情', options: '播放选项',
  physics: '头发和衣物摆动', blink: '自动眨眼', mic: '麦克风口型同步（声音仅在本页处理）',
  wire: '显示网格', reset: '重置视图', shot: '保存图片', sheet: '游戏序列帧图',
  sheetHint: '导出透明 PNG 图集和 JSON 帧数据。', clip: '动作', height: '单帧高度', fps: '每秒帧数', export: '导出',
  check: '手动调试', manual: '暂停自动动作，手动调整', pose: '手臂姿势', layers: '图层',
  light: '浅色', dark: '深色', checks: '棋盘格', exporting: '正在导出…',
  frames: '帧', tooLarge: '图集超过 8192 × 8192 像素，请降低单帧高度或帧率。',
  cancel: '取消', cancelled: '已取消导出。', saved: '导出完成。若浏览器未保存两个文件，可在下方单独下载。',
  exportFailed: '导出失败：', loadFailed: '角色加载失败：', sameSite: '只能加载本站的角色文件',
  noMic: '无法使用麦克风，请检查浏览器权限。',
  neutral: '自然', happy: '开心', surprised: '惊讶', sad: '难过', angry: '生气', sleepy: '困倦', wink: '眨单眼',
  idle: '待机', wave: '挥手', bow: '鞠躬', laugh: '大笑', tilt: '歪头', hold: '手持道具',
  headX: '左右转头', headY: '抬头低头', headZ: '头部倾斜', bodyX: '身体平移', bodyZ: '身体倾斜', breath: '呼吸',
  eyeL: '左眼开合', eyeR: '右眼开合', gazeX: '水平视线', gazeY: '垂直视线', smileEyes: '笑眼',
  browY: '眉毛高度', browAngle: '眉毛角度', mouthOpen: '嘴巴开合', mouthForm: '嘴角', armL: '左臂', armR: '右臂',
  forearm: '前臂摆动', hand: '手腕摆动', bowing: '鞠躬', hop: '跳跃', lift: '举起道具',
  walk: '行走', run: '奔跑', attack1: '普通攻击 1', attack2: '普通攻击 2', superattack: '必杀攻击', cast: '施法', sing: '吟唱', hurt: '受击', stun: '眩晕',
  death: '死亡', death1: '死亡变体 1', death2: '死亡变体 2', zzz: '睡眠', zzzzz: '睡眠变体',
};
const lang = (new URLSearchParams(location.search).get('lang') ?? 'en').toLowerCase();
const words = lang.startsWith('ja') ? JA : lang.startsWith('zh') ? ZH : EN;
export const say = (key) => words[key] ?? key;

export function translatePage() {
  document.documentElement.lang = words === JA ? 'ja' : words === ZH ? 'zh-Hans' : 'en';
  document.title = say('title');
  for (const el of document.querySelectorAll('[data-say]')) el.textContent = say(el.dataset.say);
  for (const el of document.querySelectorAll('[data-label]')) el.setAttribute('aria-label', say(el.dataset.label));
}
