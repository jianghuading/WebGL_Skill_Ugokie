// 格闘キャラクターの全動作を、ブラウザーなしで頂点の列にする。Python の `ugokie bake` から呼ばれる。
//
//   node engine/bake.mjs REQUEST.json OUT.bin
//
// Exit code 0 on success. On failure: exit code 1 and one line in English on stderr.
//
// ── REQUEST.json (UTF-8) ──────────────────────────────────────────────────────────────────────────
// {
//   "rig":     { ... },              the whole rig.json object (must have "skeleton")
//   "fps":     30,
//   "height":  280,                  standing height, sole to crown, in output units
//   "actions": ["idle", "run"],      optional; default: every action this rig can do
//   "atlas": {
//     "size":  [2048, 1024],         pixels of the finished atlas
//     "parts": { "<part id>": [x, y, w, h], ... },   where the picture of the WHOLE part.rect lies, in atlas
//                                    pixels from the top left (it may be scaled, not rotated); every part is needed
//     "fx":    [x, y, 128, 128]      a free square for the effect patches (see "fx" below)
//   },
//   "masks": {                       optional, per part: which area has pixels, so that empty mesh cells are skipped
//     "<part id>": { "size": [cols, rows], "data": "<base64>" }
//   }                                cols*rows bytes, row by row from the top left, one byte per block of part.rect
//                                    (cols x rows equal blocks cover the rect exactly). 0 = the block is fully
//                                    transparent, anything else = it has visible pixels (alpha > 8 is a good limit).
//                                    Good size: one block for every 4 canvas pixels. Without a mask no cell is
//                                    skipped, and lying figures rest on the corners of the rect: always pass it.
// }
//
// ── OUT.bin (little endian) ───────────────────────────────────────────────────────────────────────
//   bytes 0..3      "UGBK"
//   bytes 4..7      uint32 H = length of the header
//   bytes 8..8+H    header, JSON in UTF-8, padded with spaces so that 8+H is a multiple of 4
//   from 8+H        DATA
//
// header = {
//   "version": 1, "name": "...", "style": "beast" | "upright", "fps": 30, "height": 280,
//   "scale":  0.1383,                output units per canvas pixel
//   "leg":    136.2,                 one leg length in output units
//   "fx":     { "size": [128, 128], "alpha": "<base64>" },
//   "actions": {
//     "attack1": { "seconds": 1.0, "loop": false, "hits": [0.42],
//                  "frames": [ [offset, V, I], ... ] }, ...
//   }
// }
// frames[i] is the picture at i / fps seconds. A loop has round(seconds*fps) frames and continues with frame 0;
// any other action has one more, so that its last frame is the end pose.
//
// One frame starts at DATA + offset (a multiple of 4):
//   float32 xy[V][2]     origin on the ground at skeleton.origin, y UP, the fighter faces LEFT (-x),
//                        whichever way it was drawn
//   float32 uv[V][2]     in the atlas, 0..1, v DOWN from the top edge (as in Godot, PIL and OpenCV)
//   uint8   color[V][4]  r g b a, 0..255, straight alpha. Multiply with the texture, then normal alpha blending
//   uint16  index[I]     triangles in draw order, back to front; padded with zeros to a multiple of 4 bytes
// Nothing else is needed to draw a frame: parts hidden in it are left out; ghosts, trails and marks are inside.
//
// "fx": alpha of the effect patches, 128*128 bytes, row by row. Paste it into the atlas at atlas.fx as pure white
// (255, 255, 255) with this alpha. White also where the alpha is 0. If the square has another size, scale it.
//
// ── What the engine reads from a fighter's rig ────────────────────────────────────────────────────
// Parts are recognised by "id" (= layer name: "torso", "arm_N", "arm_N@draw", "weapon_sheathed", ...), not by role.
//   bones, rest      as in the contract. rest: { "<bone>": { "at": [x, y], "tip": [x, y] } }
//   pivot, tip       of parts with a "chain" (tail, hair_back, cape, skirt): root and end of the swinging axis in
//                    canvas pixels. Default: tail = skeleton hips side of the rect to its far side, others = middle
//                    of the top edge to the middle of the bottom edge.
//   chain            name in rig.physics: segments (hz, damping), inertia, gravity. breeze, ripple and phase are
//                    ignored, since they repeat every 8 s and would break the loops. A missing chain gets a default.
//   rig.palette      { "glow": "#dcebff" } optional colour of trails, sparks and ghosts
import { readFileSync, writeFileSync } from 'node:fs';
import { Performer } from './dist/performer.js';
import { drawSheet, SHEET } from './dist/effects.js';

const fail = (message) => { throw new Error(message); };

function bake(request) {
  const { rig, fps = 30, height = 280, atlas } = request;
  if (!rig?.skeleton) fail('this rig has no skeleton, only fighters can be baked');
  if (!(fps > 0 && height > 0)) fail('fps and height must be positive');
  if (!atlas?.size || !atlas.fx) fail('the request has no atlas size or fx square');
  const masks = new Map(Object.entries(request.masks ?? {}).map(([id, { size, data }]) => {
    const bytes = new Uint8Array(Buffer.from(data, 'base64'));
    if (bytes.length !== size[0] * size[1]) fail(`the mask of "${id}" has ${bytes.length} bytes, not ${size.join(' x ')}`);
    return [id, { cols: size[0], rows: size[1], data: bytes }];
  }));
  const show = new Performer(rig, masks);
  const scale = height / show.body.height;
  const names = request.actions ?? show.actions;
  const square = (id) => (id === 'fx' ? atlas.fx : atlas.parts?.[id]) ?? fail(`the atlas has no place for "${id}"`);
  const chunks = [], actions = {};
  let offset = 0;
  for (const name of names) {
    if (!show.actions.includes(name)) fail(`this rig has no action "${name}", only ${show.actions.join(', ')}`);
    const { seconds, loop, hits } = show.moves.get(name), frames = [];
    for (const _ of show.take(name, fps)) {
      const batches = show.frame();
      const V = batches.reduce((n, b) => n + b.xy.length / 2, 0), I = batches.reduce((n, b) => n + b.index.length, 0);
      if (V > 65535) fail(`${name}: too many vertices in one frame`);
      const size = V * 20 + Math.ceil(I / 2) * 4;
      const block = new ArrayBuffer(size);
      const xy = new Float32Array(block, 0, V * 2), uv = new Float32Array(block, V * 8, V * 2);
      const color = new Uint8Array(block, V * 16, V * 4), index = new Uint16Array(block, V * 20, I);
      let v = 0, i = 0;
      for (const b of batches) {
        const [ax, ay, aw, ah] = square(b.id), n = b.xy.length / 2;
        for (let k = 0; k < n; k++) {
          // 体の座標は前が +x。書き出しは必ず左向きなので、横を裏返す。
          xy[(v + k) * 2] = -b.xy[k * 2] * scale;
          xy[(v + k) * 2 + 1] = b.xy[k * 2 + 1] * scale;
          uv[(v + k) * 2] = (ax + b.uv[k * 2] * aw) / atlas.size[0];
          uv[(v + k) * 2 + 1] = (ay + b.uv[k * 2 + 1] * ah) / atlas.size[1];
        }
        for (let k = 0; k < n * 4; k++) color[v * 4 + k] = Math.round(Math.min(1, b.rgba[k]) * 255);
        for (const k of b.index) index[i++] = v + k;
        v += n;
      }
      chunks.push(new Uint8Array(block));
      frames.push([offset, V, I]);
      offset += size;
    }
    actions[name] = { seconds, loop, hits, frames };
  }
  const header = JSON.stringify({
    version: 1, name: rig.name, style: rig.skeleton.style, fps, height, scale, leg: show.body.leg * scale,
    fx: { size: [SHEET, SHEET], alpha: Buffer.from(drawSheet()).toString('base64') }, actions,
  });
  const text = Buffer.from(header), padded = Buffer.alloc(Math.ceil(text.length / 4) * 4, ' ');
  text.copy(padded);
  const start = Buffer.alloc(8);
  start.write('UGBK', 'latin1');
  start.writeUInt32LE(padded.length, 4);
  return Buffer.concat([start, padded, ...chunks]);
}

try {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) fail('usage: node engine/bake.mjs REQUEST.json OUT.bin');
  writeFileSync(output, bake(JSON.parse(readFileSync(input, 'utf8'))));
} catch (error) {
  console.error(`bake: ${error.message}`);
  process.exitCode = 1;
}
