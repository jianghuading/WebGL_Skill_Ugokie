# Original layered combat / 原图战斗

Use this offline preset for a side-on, left-facing biped holding one dagger. Use a shared stance only where the actual art supports it. Full rotations, unseen surfaces, distinct sleeves, separate facial animation or multiple weapons need a different rig. Verify each alpha layer and inspect the assembled stance before tuning timing. Retain the complete source sheet.

## Build outside the skill

Use Node 22.18+ and Python with Pillow. PYTHON can point to the interpreter. All inputs and output paths are local. A fresh directory protects previous takes. The default build needs no browser automation, account, remote model or ffmpeg.

```sh
node tools/fight-build.mjs ../actor/rig.json ../actor/take01
node tools/fight-build.mjs ../actor/rig.json ../actor/take02 ../actor/moves.json
```

Copy tools/combat-moves.json to the actor project before customizing. Use relative paths from the working directory for CLI arguments. The source path inside rig.json is relative to that JSON. Select the command for the actual input. Already drawn full frames use [combat](combat.md). Hierarchical registered art in the main format uses import-fighter and bake. Do not infer unseen limbs from a flat illustration.

## Calibrate one actor

Start from [the schematic template](../tools/rig-template.json). Its coordinates are examples only. In a transparent source sheet register five non-overlapping part regions. Record the original filename and any reuse. Rectangles are [left, top, width, height] in pixels. All markers are offsets inside that region, with +X right and +Y down. Ensure each endpoint is on real art. Use intact painted-through parts. Inspect the packed atlas over light and dark colors. For this preset the same complete leg drives both legs. Record that exception and inspect left/right occlusion. Hair, collar, scabbard and other props painted into the torso stay attached. Do not promise separately moving layers or a disappearing sheathed weapon.

- body includes the core and head. Set pivot at belt centre, shoulder on the weapon side, far at the off-hand shoulder. Place neck, head, tail and tailTip anchors. Head and tail use limited weighted deformation on that region. A separate articulated head or tail needs the full rig workflow.
- arm and offhand each have rest points [shoulder, elbow, wrist], lengths [upper, lower] in target pixels, and hand beyond wrist on the palm. Align blade.grip to that palm under the fingers. Set blade.guard and blade.tip on the usable edge. A horizontal leftward weapon is assumed.
- leg uses [hip, knee, ankle], target lengths, signed hip offsets [near, far] from pelvis, toe and a fixed planted boot angle in radians. Derive this angle from heel to toe. Bottom alpha samples at threshold 128 determine sole offset. height is pelvis height in pixels. scale converts template displacement units to pixels. Keep proportionate to target bone lengths.
- step controls mesh grid spacing in source pixels. Inspect maximum bends. Smaller spacing increases vertices, with a combined limit of 2500 per frame. view is [width, height, floor margin] in render units. Positive world Y points up. Choose enough clearance for the highest blade.
- sequence holds [move, direction] pairs. 1 attacks from right, -1 from left. The mirrored opponent has a cool tint. The optional spacing overrides the derived centre distance. The solver estimates horizontal separation from a shared contact pose. Attack height must intersect the blocking blade. Check every contact after editing. Kicks are solo in this preset and require their own target calibration for paired use.

## Tune timing

The home pair sets near and far boot X. idle supplies the nine values below. Each action has duration and contact time at in seconds. Every keys row begins with seconds relative to contact, followed by nine values in this order.

1. Forward pelvis advance and downward sink.
2. Torso angle in radians.
3. Grip X and Y relative to the weapon shoulder.
4. Blade angle then wrist angle, both radians.
5. Off-hand X and Y relative to its shoulder.

The sampler adds the idle endpoints. Use increasing times strictly within that interval. Hold poses briefly by repeating values at different times. feet contains two lists in home order. Each step is [start, end, target X, lift]. Keep intervals disjoint, return to home and retain at least one support except for intended jumps. An optional kick track replaces the near foot during the first step with [time, X, sole Y, angle] rows. Blade impacts and blocks are separate metadata events. Preview loops single actions, while exported single attacks are one-shots with their endpoint. Round timing to the selected frame rate. Gameplay should fire each event once when its clock crosses the event.

## Inspect and export

Open index.html locally with WebGL enabled. Check the marker jumps, frame stepping, mirrored action, light and dark backdrops and skeleton display. Export a transparent frame without the overlay. Inspect the opposite hand, underarm seams, face clearance, visible sole and the moment before and after contact. The overlay includes derived landmarks. The Godot resource carries sampled meshes, not an editable Skeleton2D.

checks.json contains maximum pixel deviations. sole measures the transformed lower alpha outline against the baseline during support. slip measures frame-to-frame toe motion while planted. reach measures excess or short reach before clamping. grip compares matching attachment coordinates. contact is the attacking tip's distance to the defender's blade segment at tagged frames. Neither grip nor contact proves the painted pixels overlap. Use Fighter.json peakFrame and worstReach to locate issues. Frame indices in JSON start at zero. If a limit fails, the build emits a preview and exits 2. Correct the source markers, timing or stance before accepting. Invalid structure fails with exit 1. Review the entire library per [battle](battle.md).

Optional exports below consume trusted local build output. Use Godot 4 with the supplied resource packer. Use locally installed playwright-core, gifenc and Chrome for GIF rendering. Set UGOKIE_BROWSER to msedge for Edge. GIFs sample at up to 30 fps. The viewer and Godot use the full clock.

```sh
node tools/fight-godot.mjs ../actor/take02 /path/to/godot
node tools/fight-gif.cjs ../actor/take02 duel thrust
node --test tools/test-combat.mjs tools/test-poses.mjs
```

Godot output is a standalone preview project with arrows to switch actions and space to pause. The embedded texture is taken from atlas.png. Keep clip.gd at res://clip.gd for the generated Fighter.res reference. Repack using godot/pack_clip.gd for a destination with another script path. Pass the actual FPS. Keep all actor files local unless explicitly authorized.
