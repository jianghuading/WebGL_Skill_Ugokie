# 生成图战斗动作工作流

先从已确认的角色定稿记录身份、武器长度、惯用手、面对方向和站姿脚底线。常服和换装共用动作时间。保留原图，在新目录工作。命令只读写本地文件，不调用生图或上传服务。

## 1. 生成画稿任务

安装 requirements.txt 后在技能根目录运行。省略 --moves 即生成全部五套。

```sh
python -m ugokie combat-plan --identity "灰发金眼，棕色皮甲，面向左，右手短刀" -o plan --moves slash guard
```

每个动作目录含 prompt.txt 和 timing.json。把原图与提示词一起交给 ImageGen。先确认接触姿势、守势与恢复姿势，随后补齐中间帧。分别检查剪影、刀尖轨迹、脚底和握点。特效和对手分层。若只需修复某一帧，提供前后帧和定稿作为参考，保留其余帧。模板时间可调，展示用停顿不要带进游戏。

| 名称 | 生效 / 接触 / 恢复首帧 | 观察重点 |
|---|---|---|
| slash | 5 / 5 / 7 | 转髋领先刀尖，挥过后减速 |
| charge | 6 / 7 / 8 | 蓄力有停留，刀落地才触发 |
| kick | 5 / 6 / 7 | 第 3 至 8 帧离地，靴底接盾后反向弹开 |
| guard | 4 / 5 / 7 | 第 5 帧为示例接招点，生效区间允许格挡，无攻击事件 |
| thrust | 6 / 6 / 8 | 后腿蹬地，刀尖直线延伸，回收不重复伤害 |

## 2. 输入与验收

把同画布透明 PNG 放在 plan/slash/1.png 至 10.png，或把严格等格的图集放在 plan/slash.png。编号 PNG 优先。非等格图先人工检查边界并分帧。把 ground 写进 timing.json，单位为从上往下计数的脚底像素行。air 列出腾空帧号。ms 各项为正整数毫秒。keys 是从 1 开始的三个帧号，按表头顺序。columns 只用于图集。不同帧数需同步调整这些字段。

```sh
python -m ugokie combat plan -o review-01 --moves slash guard
```

双击 review.html，检查接触前后各一帧、慢放和原速、深浅底色。预览循环便于对比。调整输入后输出到新目录。events.json 中 active_ms 为左闭右开区间，event_ms 为本次动作开始后的毫秒，hits 为秒。每次动作只在跨过事件时结算一次。格挡由实际来袭时间判定。此文件供对照，不能直接替换引擎烘焙数据。

缺帧、全透明、全不透明、尺寸或时间异常会报错。贴边、连续重复、轮廓偏离地面超过 5 px 会提示复核。检查基于原始像素、半透明阈值 128，不能区分尾巴、特效和靴底，不能自动证明握点、敌方接触或骨骼正确。禁用特效逐脚复核。按 [战斗规范](battle.md) 完成分层、遮挡、绑定、60 Hz 采样和游戏内对照。此工具只生成动作计划及预审结果。

## 三倍密度的 ImageGen 画稿

```sh
python -m ugokie combat-plan --identity "侧身朝左，右手短刀" --frames 30 --moves charge slash thrust -o plan30
```

默认仍为每招 10 张。30 张模式把每个原时段分成三格，毫秒取整的余数在组内分配。动作总时长、接触时间和生效窗口保持不变。提示词采用六列五行，依次从左向右、从上到下阅读。命令只写提示词与时间表。由助手使用 ImageGen 绘制独立姿势，检查多刀、漏帧、错手和跨格，再用 combat 导入。若图集未严格对齐，使用 1.png 到 30.png 的独立透明图。改变播放帧率不会增加原画数量。

## Reference timing and contact review

Read the actual frame delays of the supplied animation. Record them in milliseconds in a JSON file, with optional one-based pose numbers for named events. Run `node tools/reference-timing.mjs exposures.json 60` before assigning additional controls.

```json
{"ms":[300,120,120,200,330,50,120,140,120,160],"events":{"charge":5,"swing":6,"impact":7,"brace":8}}
```

- Preserve cumulative time. This example holds for 330 ms then swings for 50 ms. Impact at 1120 ms belongs to zero-based sample 68 at 60 Hz. Trigger once when time crosses the cue, even if display frames drop. Inspect any exposure with zero samples. Clamp the last one-shot sample to the end time and skip a duplicated closing pose on replay.
- Keep an exposure sheet separate from any template plan. Add controls around acceleration, reversals and contact. Report source poses, newly drawn images, rig keys and sampled frames separately. A rig key does not fulfill a requested new drawing. Verify registered layers and complete joint chains before reuse.
- Inspect with effects and camera shake disabled. Scrub the wrist through the overhead lift, check the hand and hilt together, and evaluate the transformed tip against the ground. Constrain the grip using blade length and angle before solving the arm. Verify planted soles, weight transfer, free arm, garment overlaps and head clearance. Let ears, fringe, collar and tail settle before looping.
- Anchor highlights and impacts to the evaluated weapon. Compare the last pre-hit sample, first contact and follow-through with and without effects. Review the encoded crop including titles at full speed and in slow motion. Keep the original take intact until the review is accepted.
- For held weapons, compare enlarged effect-free crops at rest, lift, apex, release and contact. Fit the hilt between thumb and curled fingers, preserve a readable pommel, and blend into the forearm outside the knuckles. Check the far sleeve and grasp separately at hair and ear crossings. A passing joint audit alone cannot verify finger contact.
- Check the free hand as closely as the weapon. First decide whether the hand balances the swing or carries weight. A low stance or blade contact alone does not imply hand contact. Keep a balancing arm free through follow-through and ease it back with the torso. For an intentional ground brace, follow the shoulder, elbow, wrist, palm and fingertip through approach, load and release. Avoid a hand swap during the arc. Pin the contact in stage coordinates while the torso settles, verify no sliding or penetration, and review the silhouette with effects disabled.

### Grounded strikes and follow-through

- Inspect the local rotation and translation key intervals of the reference trunk, hand and secondary chains. Compare their timing in milliseconds. Repeated slot keys can hold the same attachment. Count real changes separately. Treat timings as observations for the chosen move and author new motion for the target anatomy.
- Identify the support side before each step. Track rendered sole height in a transparent, effect-free pass around each ankle, and verify planted world X separately. Exclude weapons and other overlapping artwork. Flag unexplained double flight in grounded moves. Check both landing and withdrawal.
- Check the elevated weapon path against both ears and the silhouette during entry and exit. Keep the tip fixed during a deliberate contact hold, then release before the recovery step. Derive the trail from the evaluated tip positions.
- Let body motion drive the local offsets of the fringe, collar and successive tail segments. Inspect delays with effects off and verify the end pose. Compare the old and new exports at the same scale, speed and hit time.

### Standing combat batches

1. Inspect reference tracks separately for idle, strikes, casts and reactions. Count distinct attachment values, not just attachment keyframes. Use the observed timing to inform new poses without importing reference art or key arrays. Verify actual registered hand shapes, sleeve depth, eye and mouth patches for every outfit.
2. Keep the target engine's hit clock. Return recoverable one-shots to a shared ready pose. Check attack reach at game scale with the blade, fingers and forearm visible. Inspect shoulder-to-wrist length and the near ear at the high point. Inspect the counter-hand arc without forcing support. Scrub neighboring strike events with all effects off.
3. For a subset of grounded actions sharing a ready pose, run the normal fighter audit first. Then run the following from the skill directory with paths to the generated files.

```sh
node tools/audit-stance.mjs meta.json rigs.json idle original-feet.json winter-feet.json
```

Metadata includes name, fps and actions keyed by move with frames, seconds, loop and hits in seconds. Rig samples follow audit-rig. Each scan is an object mapping move names to arrays of signed [left, right] sole offsets in rendered pixels. Positive points downward. Isolate the sole regions on transparent output with shadows disabled. Document threshold, resolution and scale. This check allows two pixels at the lowest sole and 0.01 world units of grip-length and seam error. It verifies the initial loop pose and both ends of one-shots. Inspect loop velocity and horizontal slip separately. Exclude intentional jumps, permanent knockdowns and locomotion cycles with other seam poses.
4. Test the exported resource in the engine. Compare outfits at identical times, including maximum flexion and hit samples. Skip subpixel spark polygons, check capture logs, and test the review controls. Keep preview-only VFX and game routing changes explicit in delivery notes.

### Shared grip corrections

For a repeated grip defect, inspect the shared attachment before tweaking individual clips. Preview a magnified contact sheet for each hand variant and outfit. Look for fingers hanging under the handle, an open thumb, a disconnected wrist, and a pommel apparently embedded in the forearm. Use an anatomically closed grasp with a thumb crossing the curled fingers. Bind the weapon and knuckles in the same local grip frame. Aim the proximal wrist seam toward the elbow, and keep the relaxed hand angle independent of the strike angle. Check depth order at the wrist and ear separately. For a cosmetic repair, compare the previous and revised grip track at every sample and blade tip positions on every hit cue. Validate the final engine render as well as the bone data.
