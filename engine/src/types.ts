/** rig.json を書く Python ツールと、このエンジンの間のデータ仕様。 */

export type Role =
  | 'back_hair' | 'body' | 'arm' | 'skirt' | 'face' | 'ear' | 'nose'
  | 'eye_white' | 'iris' | 'highlight' | 'lash_upper' | 'lash_lower' | 'brow'
  | 'mouth_line' | 'mouth_inside'
  | 'hair_side' | 'hair_front' | 'ahoge' | 'headwear' | 'body_accessory' | 'tail'
  /** 垂れた布、ひじを中心に振る素肌の前腕、手の上に浮かぶ物。 */
  | 'cloth' | 'forearm' | 'prop'
  /** 閉じた目の絵：休んでいる時と、笑っている時。 */
  | 'lash_shut' | 'lash_smile'
  /** 格闘キャラクター（`skeleton` を持つリグ）。描き方は役ではなくレイヤー名（id）で決まる。 */
  | 'head' | 'torso' | 'leg' | 'cape' | 'weapon' | 'eyes_shut' | 'mouth_open';

/** ひとりでに動くものは、すべてこの秒数で繰り返す。継ぎ目のないループとして書き出せる。 */
export const LOOP = 8;

export type Side = 'L' | 'R';
export type Vec2 = [number, number];

export interface RigPart {
  id: string;
  role: Role;
  /** rig.json からの相対パス。 */
  file: string;
  /** 切り抜いたテクスチャのキャンバス上の位置：x、y、幅、高さ。 */
  rect: [number, number, number, number];
  /** キャラクター自身から見た左／右。 */
  side?: Side;
  /** このパーツを使う腕のポーズ。省略すると常に描く。 */
  pose?: string[];
  /** 前腕のみ：手首。`pivot` がひじ。 */
  tip?: Vec2;
  /** メッシュの分割数：列、行。 */
  mesh?: [number, number];
  /** このパーツのアルファの内側にだけ描く。 */
  clip?: string;
  /** 揺れの支点になる関節や根元。既定は矩形の上辺中央。 */
  pivot?: Vec2;
  /** 属する毛束の、支点から下への長さ。既定は矩形の下端まで。 */
  reach?: number;
  /** 頭の表面より手前（+）か奥（-）への距離（頭の半径単位）。 */
  depth?: number;
  opacity?: number;
  /** 前髪の上にこの不透明度で描き直し、表情を読み取れるようにする。 */
  showThrough?: number;
  /** 開いた目の一部。目が閉じると lash_shut / lash_smile の絵に置き換わる。 */
  swap?: boolean;
  /** このパーツを揺らす物理チェーン。 */
  chain?: string;
  /** 格闘キャラクターのみ：このパーツが沿って曲がる骨。根元から先へ。 */
  bones?: string[];
  /** 別の絵から来たパーツの、その絵の中での関節。skeleton.bones と違うときだけ。 */
  rest?: Record<string, { at: Vec2; tip: Vec2 }>;
}

export interface Bone { at: Vec2; tip: Vec2; parent: string | null }

/** 格闘キャラクターの骨格。座標はすべてキャンバスのピクセル。 */
export interface Skeleton {
  /** beast は四つんばい、upright は立ち姿。動作の組がこれで決まる。 */
  style: 'beast' | 'upright';
  facing: 'left' | 'right';
  /** 足裏の y と、支えている手足の中間の x。書き出しの原点になる。 */
  ground: number;
  origin: number;
  bones: Record<string, Bone>;
}

export interface EyeAnchor {
  center: Vec2;
  /** 目の開きの、幅の半分と高さの半分。 */
  half: Vec2;
}

export interface RigAnchors {
  /** 頭の中心と、縦横の半径。 */
  head: { center: Vec2; radius: Vec2 };
  chin: Vec2;
  /** 首が肩から出る位置。頭はこの点を中心に傾く。 */
  neck: Vec2;
  /** 胴体はこの点を中心に傾く。 */
  hips: Vec2;
  eyes: Partial<Record<Side, EyeAnchor>>;
  mouth: { center: Vec2; half: Vec2 };
}

export interface ChainSpec {
  /** 節ごと、根元から：固有振動数（Hz）と減衰比（1 = 行き過ぎない）。 */
  segments: { hz: number; damping: number }[];
  /** 根元の動きがチェーンを振る強さ。 */
  inertia: number;
  /** 頭が傾いたとき、重力がチェーンをまっすぐ戻す度合い。0..1。 */
  gravity: number;
  /** 待機中のそよ風（ラジアン）。 */
  breeze?: number;
  /** 毛束を下る波：大きさ（頭の半径単位）、その上の波の数、1 LOOP あたりの周期数。 */
  ripple?: { size: number; waves: number; speed: number };
  /** そよ風と波の時間をずらし、隣同士がそろって動かないようにする。0..1 */
  phase?: number;
}

export interface Rig {
  version: 1;
  name: string;
  canvas: [number, number];
  anchors: RigAnchors;
  /** 奥から手前へ。 */
  parts: RigPart[];
  /** 腕のポーズ。待機ポーズが先頭。 */
  poses?: string[];
  physics: Record<string, ChainSpec>;
  /** あれば格闘キャラクター。なければこれまでどおりの正面の立ち絵。 */
  skeleton?: Skeleton;
  /** 軌跡、火花、残像の色。 */
  palette?: { glow?: string };
}

export interface Params {
  /** 頭の向き（+ = 見る人の右）、うなずき（+ = 上）、傾き。-30..30。 */
  headX: number; headY: number; headZ: number;
  /** 胴体の移動と傾き。-10..10。 */
  bodyX: number; bodyZ: number;
  breath: number;
  eyeL: number; eyeR: number;
  gazeX: number; gazeY: number;
  smileEyes: number;
  browY: number; browAngle: number;
  mouthOpen: number; mouthForm: number; mouthWidth: number;
  armL: number; armR: number;
  /** 振る前腕とその手。-1..1。 */
  forearm: number; hand: number;
  /** おじぎ、跳ね、持ち物の持ち上げ。0..1。 */
  bow: number; hop: number; lift: number;
}

export const NEUTRAL: Readonly<Params> = Object.freeze({
  headX: 0, headY: 0, headZ: 0, bodyX: 0, bodyZ: 0, breath: 0,
  eyeL: 1, eyeR: 1, gazeX: 0, gazeY: 0, smileEyes: 0,
  browY: 0, browAngle: 0, mouthOpen: 0, mouthForm: 0, mouthWidth: 0, armL: 0, armR: 0,
  forearm: 0, hand: 0, bow: 0, hop: 0, lift: 0,
});

export const RANGES: Readonly<Record<keyof Params, readonly [number, number]>> = Object.freeze({
  headX: [-30, 30], headY: [-30, 30], headZ: [-30, 30], bodyX: [-10, 10], bodyZ: [-10, 10],
  breath: [0, 1], eyeL: [0, 1.15], eyeR: [0, 1.15], gazeX: [-1, 1], gazeY: [-1, 1], mouthWidth: [-1, 1],
  smileEyes: [0, 1], browY: [-1, 1], browAngle: [-1, 1], mouthOpen: [0, 1], mouthForm: [-1, 1],
  armL: [-1, 1], armR: [-1, 1], forearm: [-1, 1], hand: [-1, 1], bow: [0, 1], hop: [0, 1], lift: [0, 1],
});
