import { Puppet, japaneseSpeech, speechAt } from '../../engine/dist/index.js';

// 文字列、読み、訳、身体、表情は独立。音声があれば録音の時計を使う。
const lines = [
  ['あっ、こっちこっち！', 'あっ、こっちこっち！', 'Hey, over here!', 'wave', 'smile', './voice/01.mp3', [0.64]],
  ['ねえ、あの灯り、見える？', 'ねえ、あのあかり、みえる？', 'See those lights over there?', 'talk', 'neutral', './voice/02.mp3', [0.65, 1.65]],
  ['えっ、先に行くの？', 'えっ、さきにいくの？', 'Wait, you’re going on ahead?', 'tilt', 'surprised', './voice/03.mp3', [0.58]],
  ['もう！　ひとりで行かないでよ。', 'もう！ひとりでいかないでよ。', 'Hey! Don’t go off on your own!', 'protest', 'angry', './voice/04.mp3', [0.74]],
  ['……心配したんだから。', '…しんぱいしたんだから。', '…I was worried about you.', 'talk', 'sad', './voice/05.mp3', []],
  ['ほら、手を出して。', 'ほら、てをだして。', 'Here, give me your hand.', 'hold', 'smile', './voice/06.mp3', [0.61]],
  ['ふふっ。今度は、一緒に行こうね。', 'ふふっ。こんどわ、いっしょにいこうね。', 'Hehe. Let’s go together this time, okay?', 'delight', 'happy', './voice/07.mp3', [0.81, 1.82]],
];
const copy = {
  en: {
    title: 'A Promise at Dusk', name: 'Enjaku', controls: 'Playback controls', prev: 'Previous line',
    camera: 'Close-up', wide: 'Waist up', audio: 'Audio', auto: 'Auto', replay: 'Replay', next: 'Next ▸', restart: 'Restart ↺',
    start: 'Play ▸', cast: 'Enjaku', castStatus: 'Japanese voice',
    silentStatus: 'Silent preview', recording: 'Synced audio', readingStatus: 'Read aloud',
    'voice-title': 'Voice & music', 'music-label': 'Music', silent: 'Silent preview', read: 'Read aloud',
    available: 'Your device can read the Japanese lines aloud. Lip movements follow the kana timing.',
    unavailable: 'Enjaku’s Japanese voice is included. Your device has no additional Japanese voice.',
    'file-label': 'Recording for this line', choose: 'Choose audio', reading: 'Reading (hiragana or katakana)',
    instructions: 'Edit the reading to match the recording, or leave it blank to follow volume alone. Audio stays on this device until you reload the page.',
    close: 'Back', apply: 'Play recording', missing: 'Choose an audio file first.', invalid: 'Enter the reading in kana.',
    failed: 'Couldn’t play this recording.', loading: 'Loading…', loadFailed: 'Couldn’t load Enjaku.',
  },
  ja: {
    title: '灯りの約束', name: 'エンジャク', controls: '再生操作', prev: '前のセリフ',
    camera: 'アップ', wide: '引き', audio: '音声', auto: '自動', replay: 'もう一度', next: '次へ ▸', restart: '最初から ↺',
    start: '再生 ▸', cast: 'エンジャク', castStatus: '日本語音声',
    silentStatus: '無音プレビュー', recording: '音声同期', readingStatus: '読み上げ',
    'voice-title': '音声とBGM', 'music-label': 'BGM', silent: '無音プレビュー', read: '読み上げ',
    available: '端末の日本語音声で読み上げます。口の動きは読み仮名の長さから推定します。',
    unavailable: 'エンジャクの音声を収録しています。端末の日本語読み上げ音声はありません。',
    'file-label': 'このセリフの音声', choose: '音声を選ぶ', reading: '読み仮名（ひらがな・カタカナ）',
    instructions: '音声に合わせて読み仮名を編集してください。空欄なら音量だけで口を動かします。音声は端末内で処理し、ページを再読み込みすると消えます。',
    close: '戻る', apply: '音声を再生', missing: '音声ファイルを選んでください。', invalid: '読み仮名を入力してください。',
    failed: '音声を再生できませんでした。', loading: '読み込み中…', loadFailed: 'エンジャクを読み込めませんでした。',
  },
};
const $ = id => document.getElementById(id);
const canvas = document.querySelector('canvas'), dialog = document.querySelector('dialog');
const synth = window.speechSynthesis;
const recordings = new Map();
const clips = new Map();
const quiet = { mouthOpen: 0, mouthWidth: 0 };
let puppet, index = 0, auto = false, closeUp = false, mode = 'cast', session, context;
const localVoice = () => synth?.getVoices().find(v => /^ja(-|$)/i.test(v.lang) && v.localService);
const now = () => performance.now() / 1000;
const duration = track => track.at(-1)?.end ?? 0;
let ui;

// 曲は台詞を切り替えても続ける。声の解析にはBGMを混ぜない。
let musicGain, musicLoading = false;
function mixMusic(fade) {
  if (!musicGain) return;
  const voiced = session?.player || session?.utterance || session?.status === 'loading';
  const finished = session?.ended && index === lines.length - 1;
  const silent = session ? !voiced : mode === 'silent';
  const speaking = voiced && !session.ended;
  const level = silent || finished ? 0 : $('music').valueAsNumber / 100 * (speaking ? 0.7 : 1);
  musicGain.gain.setTargetAtTime(level, context.currentTime, fade ?? (speaking ? 0.05 : 0.45));
}

async function startMusic() {
  if (musicGain || musicLoading) return;
  musicLoading = true;
  try {
    const response = await fetch('./lanterns-at-dusk.mp3');
    if (!response.ok) throw new Error('Music ' + response.status);
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    musicGain = context.createGain();
    musicGain.gain.value = 0;
    source.connect(musicGain).connect(context.destination);
    source.start();
    mixMusic(0.32);
  } catch (error) {
    musicGain = null;
    console.warn('Music playback failed', error);
  } finally {
    musicLoading = false;
  }
}

function showLine() {
  const [jp, , en] = lines[index];
  $('line').textContent = ui === copy.ja ? jp : en;
  $('translation').textContent = ui === copy.ja ? '' : jp;
  $('next').textContent = !session ? ui.start : index === lines.length - 1 ? ui.restart : ui.next;
  $('replay').hidden = !session;
  $('source').textContent = ui[session?.status ?? 'castStatus'];
}

function language(lang) {
  ui = copy[lang];
  document.documentElement.lang = lang;
  document.title = ui.title + ' · ' + ui.name;
  for (const id of ['title', 'name', 'audio', 'auto', 'replay', 'voice-title', 'cast', 'silent', 'read',
    'music-label', 'file-label', 'choose', 'reading', 'instructions', 'close', 'apply']) $(id).textContent = ui[id];
  canvas.setAttribute('aria-label', ui.name);
  document.querySelector('nav').setAttribute('aria-label', ui.controls);
  $('prev').setAttribute('aria-label', ui.prev);
  $('alias').hidden = lang === 'ja';
  $('translation').hidden = lang === 'ja';
  $('language').lang = lang === 'ja' ? 'en' : 'ja';
  $('language').textContent = lang === 'ja' ? 'English' : '日本語';
  $('camera').textContent = closeUp ? ui.wide : ui.camera;
  if (puppet) showLine();
  else $('line').textContent = ui.loading;
}

function stopLine() {
  const last = session;
  session = null;
  if (!last) return;
  if (last.utterance) synth.cancel();
  last.player?.stop();
  puppet.speech = quiet;
}

function finishLine(s) {
  if (session !== s || s.ended) return;
  s.ended = now();
  mixMusic();
}

// 収録音声の無音区間で読みを分割し、前後のフレーズの長さを独立させる。
async function loadClip(row) {
  const [, kana, , , , file, cuts] = lines[row];
  const response = await fetch(file);
  if (!response.ok) throw new Error('Voice clip ' + response.status);
  const buffer = await context.decodeAudioData(await response.arrayBuffer());
  const pcm = buffer.getChannelData(0);
  const phrases = kana.split(/[、。！？…]+/).filter(Boolean);
  const bounds = [0, ...cuts, buffer.duration];
  const track = phrases.flatMap((phrase, i) => {
    const start = bounds[i], end = bounds[i + 1];
    const samples = pcm.subarray(Math.round(start * buffer.sampleRate), Math.round(end * buffer.sampleRate));
    return japaneseSpeech(phrase, end - start, samples).map(cue =>
      ({ ...cue, start: start + cue.start, end: start + cue.end }));
  });
  return { buffer, track };
}

async function play(i) {
  stopLine();
  index = (i + lines.length) % lines.length;
  const [text, kana, , action, expression] = lines[index];
  $('count').textContent = [index + 1, lines.length].map(n => String(n).padStart(2, '0')).join(' / ');
  puppet.expression = expression;
  const recording = recordings.get(index);
  const s = session = { track: [], start: Infinity, status: 'loading' };
  showLine();
  if (recording || mode !== 'silent') {
    const row = index;
    try {
      context ??= new AudioContext();
      await context.resume();
      if (session !== s) return;
      void startMusic();
      if (recording || mode === 'cast') {
        if (!recording && !clips.has(row)) clips.set(row, loadClip(row));
        const clip = recording ?? await clips.get(row);
        if (session !== s) return;
        const player = context.createBufferSource();
        player.buffer = clip.buffer;
        player.connect(context.destination);
        const start = context.currentTime + 0.05;
        player.start(start);
        Object.assign(s, { player, start, track: clip.track, length: clip.buffer.duration,
          status: recording ? 'recording' : 'castStatus' });
      }
    } catch (error) {
      if (!recording) clips.delete(row);
      if (session !== s) return;
      console.warn('Voice playback failed', error);
    }
  }
  puppet.play(action);
  if (!s.player) {
    s.track = japaneseSpeech(kana);
    s.length = duration(s.track);
    s.start = now() + 0.22;
    s.status = 'silentStatus';
  }
  if (!recording && mode === 'read' && localVoice()) {
    const u = s.utterance = new SpeechSynthesisUtterance(text);
    s.status = 'readingStatus';
    u.voice = localVoice();
    u.lang = 'ja-JP';
    u.rate = 0.95;
    s.start = Infinity;
    s.deadline = now() + 4;
    u.onstart = () => { if (session === s) { s.start = now(); s.deadline = s.start + s.length * 2 + 2; } };
    u.onend = () => finishLine(s);
    u.onerror = () => {
      if (session !== s) return;
      s.utterance = null;
      s.start = now();
      s.status = 'silentStatus';
      mixMusic(0.05);
      showLine();
    };
    synth.speak(u);
  }
  mixMusic(0.05);
  showLine();
}

function frame(dt) {
  const s = session;
  if (s && s.status !== 'loading') {
    const time = (s.player ? context.currentTime : now()) - s.start;
    if (s.utterance && now() > s.deadline && !s.ended) { finishLine(s); synth.cancel(); }
    if (!s.utterance && time >= s.length && !s.ended) finishLine(s);
    puppet.speech = s.ended ? quiet : speechAt(s.track, time);
    if (auto && s.ended && now() - s.ended > 1.15) {
      if (index === lines.length - 1) toggleAuto();
      else play(index + 1);
    }
  }
  // 全身の高さではなく、頭の大きさを基準に画角を決める。
  const [w, h] = puppet.rig.canvas, { center, radius } = puppet.rig.anchors.head;
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const scale = Math.min(height / (closeUp ? 4.5 : 7.75), width / (closeUp ? 3.7 : 5.1)) / radius[1];
  const target = scale / Math.min(width / w, height / h);
  const blend = 1 - Math.exp(-dt * 10);
  const view = puppet.view;
  view.zoom += (target - view.zoom) * blend;
  const fit = Math.min(width / w, height / h) * view.zoom;
  view.panY = (h / 2 - center[1]) * fit / height - (closeUp ? 0.16 : 0.165);
  view.panX = (w / 2 - center[0]) * fit / width;
}
function toggleAuto() {
  auto = !auto;
  $('auto').setAttribute('aria-pressed', String(auto));
  if (auto && !session) play(index);
}
function voices() {
  $('read').disabled = !localVoice();
  $('voice-note').textContent = localVoice() ? ui.available : ui.unavailable;
  for (const key of ['cast', 'silent', 'read']) {
    $(key).setAttribute('aria-pressed', String(!recordings.has(index) && mode === key));
  }
}

async function main() {
  puppet = await Puppet.load(canvas, './rig.json');
  puppet.autoAction = false;
  puppet.actionFaces = false;
  const next = () => play(session ? index + 1 : index);
  canvas.onclick = $('next').onclick = next;
  $('prev').onclick = () => play(index - 1);
  $('replay').onclick = () => play(index);
  $('auto').onclick = toggleAuto;
  $('camera').onclick = () => {
    closeUp = !closeUp;
    $('camera').setAttribute('aria-pressed', String(closeUp));
    $('camera').textContent = closeUp ? ui.wide : ui.camera;
  };
  $('language').onclick = () => language($('language').lang);
  $('music').oninput = () => {
    $('level').value = $('music').value + '%';
    mixMusic(0.05);
  };
  $('choose').onclick = () => $('file').click();
  $('file').onchange = () => { $('filename').textContent = $('file').files[0]?.name ?? ''; };
  document.addEventListener('keydown', e => {
    if (dialog.open || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft') play(index - 1);
    else if (e.key === 'ArrowRight' || (e.key === ' ' && e.target === document.body)) { e.preventDefault(); next(); }
  });
  $('audio').onclick = () => {
    stopLine();
    mixMusic();
    if (auto) toggleAuto();
    voices();
    $('file').value = '';
    $('filename').textContent = recordings.get(index)?.name ?? '';
    $('kana').value = recordings.get(index)?.kana ?? lines[index][1];
    $('error').textContent = '';
    dialog.showModal();
  };
  synth?.addEventListener('voiceschanged', voices);
  for (const key of ['cast', 'read', 'silent']) $(key).onclick = () => {
    mode = key;
    recordings.delete(index);
    dialog.close();
  };
  $('close').onclick = () => dialog.close();
  dialog.onclose = () => play(index);
  $('apply').onclick = async () => {
    const file = $('file').files[0], kana = $('kana').value.trim();
    const row = index;
    $('apply').disabled = true;
    try {
      context ??= new AudioContext();
      await context.resume();
      const buffer = file ? await context.decodeAudioData(await file.arrayBuffer()) : recordings.get(row)?.buffer;
      if (!buffer) { $('error').textContent = ui.missing; return; }
      const track = japaneseSpeech(kana || 'あ', buffer.duration, buffer.getChannelData(0));
      if (!dialog.open || index !== row) return;
      recordings.set(row, { buffer, kana, track, name: file?.name ?? recordings.get(row)?.name });
      dialog.close();
    } catch (error) {
      $('error').textContent = error.message.startsWith('Use kana') ? ui.invalid : ui.failed;
    } finally { $('apply').disabled = false; }
  };
  // 最初の操作で AudioContext を開始し、一行目を飛ばさずに再生する。
  puppet.expression = lines[0][4];
  puppet.speech = quiet;
  $('count').textContent = '01 / ' + String(lines.length).padStart(2, '0');
  showLine();
  frame(1);
  puppet.start(frame);
}
language(/^ja(-|$)/i.test(new URLSearchParams(location.search).get('lang')) ? 'ja' : 'en');
main().catch(error => { $('line').textContent = ui.loadFailed; console.error(error); });
