# Battle animation / 戦闘アニメーション

Keep licensed character art, prompts and project timelines outside the skill repository. Use synthetic test fixtures. Quote the number of paid calls and price before drawing. Check the active budget. Reuse completed task IDs on download failure.

For a new actor sheet start with [automatic part and joint detection](auto-fighter.md). For a verified parts atlas, see [layered combat](layered-combat.md) for offline two-link motion and paired contact checks. See [Generated combat keys](combat.md) for offline drawing plans and contact review before binding.

## Mandatory layer gate

Before binding, inspect separate registered alpha layers for each moving limb and the core with hidden areas filled. Separate parts with independent depth or occlusion. A verified arm or leg layer may drive multiple connected bones and may be instanced for symmetric limbs. Keep a manifest of sources, offsets and reuse. Inspect an alpha contact sheet, reassembly and maximum bend previews. If a layer is incomplete, regenerate or repair it and repeat verification. Never pass off a keyed full-body sheet, polygon cutouts, a joint overlay or higher fps as a replacement for decomposition. Without suitable layers or permission to generate them, report the missing inputs and stop before rigging. Special pose inserts can supplement the verified rig.

## Rig and cutout priorities

1. Prefer a complete skeleton per distinct locomotion stance wherever possible. Plan the root, pelvis, spine, neck, head, both shoulders, elbows, wrists, hands, hips, knees, ankles and toes. Add secondary controls for ears, hair, cloth, equipment and tail when present. Use separate quadruped and upright contact plans. Record parent relationships, actual posed coordinates and the attachments they drive. Document exceptions for rigid props, inaccessible art, special keys and non-rigged clips.
2. For Nano Banana 3 images needing transparency, use EnjakuAI intelligent background removal first. Query available matting options at runtime. Quote the cost before calls. Preserve the alpha of existing transparent layers. If EnjakuAI is unavailable, offer the user's own matting model or green-screen keying and follow their choice. Never silently fall back. Check alpha at fingertips and hair on a contrasting background, then verify all cells before binding. Lock frame coordinates when replacing an atlas.
3. Separate background problems from internal seams. Inspect wrists, folded cuffs and knees at maximum flexion. Use connected UV strips and overlapping rounded ends, keeping unrelated pixels outside the cut line. Test the complete cycle over a high-contrast floor. Verify left and right contact, sole height, the transition across the loop boundary and the action actually played in game.
4. See tools/gait.mjs for stride(phase,travel,duty,lift), joint registration, multi-link controls, subdivided panels and ribbon skinning. Use opposite phases for paired legs. Offset forelimbs separately in a four-beat walk. Bind phase to distance travelled divided by scaled stride. Compare equal playback rates and include a slow joint overlay. The hierarchy is sampled offline to UGMS, not stored as an editable Godot Skeleton2D.

## Choose a workflow

For a layered fighter with the battle extension installed, use `python -m ugokie import-fighter --help` and `python -m ugokie bake --help`. Check joints before baking. Motion sources live in engine/src/battle-beast.ts and battle-upright.ts. Rebuild with node --no-warnings engine/build.mjs after TS changes. Check availability first, standalone installations may only have the tools below.

For standalone key drawings, use the Node 22+ tools below as supporting material. Always decompose the character before binding and delivering a rig. Use separate key drawings for the change of stance, attack contact, knockout and sleep. Keep the same approved reference, hand, weapon and facing. Ask for a 3×3 sheet on a simple uniform background with wide gutters, one connected full figure per cell, no shadows, FX or labels. Choose another workflow for green outfits or disconnected accessories. Inspect both leading legs and the passing pose. Check tiny silhouettes against a dark background.

## Export

1. For transparent sheets set UGOKIE_ALPHA=1. Only use the green key path when selected. Set FFMPEG to the executable if absent from PATH. Run `node tools/poses.mjs atlas a.png b.png`. Supply 1–5 square sheets, in order. Each is decoded at 2048 square. The tool rejects a count other than nine large components. Check order visually, including tips and toes. Each numbered rect gets a padded slot. The white sample is for vector effects.
2. Supply game metadata JSON with name, fps, texture and actions keyed by name, each with frames, seconds, hits and loop. Preserve the runtime contract. Supply a trusted local timeline module exporting `function animate({action,f,t,phase,info,meta,sprite,solid})`. Call `sprite(index,height,anchorX=0.5,x=0,y=0,rgba)` in drawing order. Origin is floor centre, Y up, anchorX is a fraction of the trimmed width. Set height by head size, then align contacts. `solid([[x,y],...],rgba)` draws a four-corner polygon; RGBA bytes may be per vertex. Keep effects separate from body positions. Time hits to game events, hold contact briefly and recover. Use whole poses, no long crossfades.
3. Run `node tools/pose-bake.mjs atlas.json timeline.mjs metadata.json Fighter`. Copy atlas.png as Fighter.png. Preserve mipmap settings and import in Godot. Run `godot --headless --path PROJECT --script /absolute/path/godot/pack_clip.gd -- /absolute/Fighter.mesh res://units/Fighter.png res://units/Fighter.res res://clip.gd`. The project script must export frames and atlas and read [indices,xy,uv,colors] at the authored fps.
4. Back up existing files first. Check loops, impact frames, floor and return to idle in game at map and duel size. Verify resource loading and action counts. Keep originals until approved.

## Articulated animation at 60 Hz / 60 fps の戦闘モーション

A higher sample rate needs continuous motion. For a large silhouette change, author new poses. For sustained locomotion, articulate the body with separate upper/lower limb polygons and stage depth from far limbs through torso to near limbs. Use shoulder and hip attachments in torso coordinates. Guide the elbow across singularities. Set the ankle by the lowest sole point after rotation. Check the arc of the weapon against the face on both draw and return.

- Import joint, segment, rigid, cycle and triangulate from tools/articulation.mjs. Use a simple ordered polygon in trimmed sprite pixels. Cache its triangle indices. Transform each point with the corresponding joint transform, converting to game coordinates at the end. Pass mesh(index, positions, localUVPixels, triangleIndices, rgba) in the timeline. The two-link solver stretches unreachable limbs. Inspect extremes for overextension. Cycle keys start at 0 and increase strictly below 1. Check crossing trajectories for overshoot. secondary() weights a trunk and neck over an anchored base for minor follow-through only.
- Append 60 to the pose-bake command and to the Godot pack command after the script resource path. The clip script must expose `@export var fps: float = 30.0` and use `int(time * fps)` for lookup. Old clips retain the default. Author times in seconds (t), loops by phase, and event times in the metadata. Loop frames exclude the endpoint. One-shots include it. Frame keys authored at 30 Hz should use t * 30 as the reference clock.
- Validate packed fps, frame counts, unchanged hits, last frame, UV bounds, and distinct geometry. Deliberate hit stops and settled knockouts may repeat. Render equal elapsed times at 60 fps for comparison, and label slow motion. Test with `node --test tools/test-poses.mjs`. Keep comparison assets in the project.
### Resting poses / 接地

For sleep or a prone pose, measure the support line at the cheek, forearm, knee and boot. A hanging tail tip is an unreliable anchor. Use grounded(ctx,index,columns,scale,originX,breath,curl) with columns [localX,supportY] spanning the trimmed image. Add a third Y value from the first foreground seam column onward to split a right-side tuft. curl(x,y) returns its pixel offset. Keep the seam covered. Review the entire breathing loop against a visible floor line at actual display size.
### Layer quality before speed

Layer decomposition is mandatory before binding. Use Nano Banana 3 transparent layer decomposition by default. Reuse verified registered layers if supplied. Ask for registered full canvas layers with occluded fabric, limb ends and joint caps painted through. Use small batches. Check each layer separately on a dark background, compare the recombined pose to the reference and reject missing fingers, extra props, collapsed cuffs or mask fragments. For major pose changes obtain additional keys. A full-character background mask alone cannot reconstruct hidden parts. Preserve supplied alpha. For an opaque result use EnjakuAI intelligent background removal first. The explicit green-screen fallback requires UGOKIE_KEY=green and user selection. Maintain a source map and show the rig overlay and bent joints at large scale.
Use tools/skin.mjs for complete registered arm and leg layers. lattice(index, bounds, step) defines the local UV mesh. limb(rest, pose, distalAngle, flex, tipFlex) returns a continuous mapping. Both point arrays have three joints in the same coordinate units. Track fingertips or toes with the distal rotation. Inspect overlapping layers on folds; do not fill a gap with unbound rectangular scraps.
### Independent fringe and collar / 前髪と襟

For independently moving fringe and fur, decompose each distinct view into the painted-through base, isolated fringe and isolated collar on registered transparent canvases. Do not leave a duplicate fringe or collar on the base. Verify eyebrows, the neckline, tie, shoulders and hair overlaps. Keep the fringe anchored to the head, the collar clasp attached to the chest, and drive each outer tip separately. Check the eyelids and weapon at maximum excursion. Use a matching view for front idle and side movement.

Use tools/follow.mjs follow(points, options) with anchor positions sampled in seconds at the clip fps. Select different damping and frequency for each material. Warm periodic motion before baking and ease non-loop offsets to rest. follower(parent,root,tip,angle,flex,lift) pins the root and distributes rotation to the ends. Use tools/alpha-grid.mjs prune(grid,rgba,width,height) on local RGBA data before packing to stay within vertex limits. Export and inspect the moving skeleton and the clean composite side by side at gameplay size and enlarged.
For every loop, drive breathing by an integer number of cycles within that clip. Compare the last-to-first tip displacement with the largest internal step, excluding the wrap from the baseline. Check a one-shot separately for return to rest. A shared idle clock can produce a visible pop when used for a shorter walk cycle.

## Reusing a rig across skins

1. Keep the approved action sources, registered alpha layers, rest poses, mesh coordinates, bone names, pivots and hit times as the baseline. A skin manifest maps semantic slots to independent artwork. Reuse the same clips for every compatible skin. Keep character assets outside the skill.
2. For palette variants, preserve alpha, UV layout, grid registration and effect pixels. Limit tinting to the garment material. Inspect fingers, faces, eyes, exposed skin and weapons for spill. New ornaments need their own transparent layers. Recheck newly generated layers for opaque backgrounds, unexpected order and registration.
3. Attach equipment to named bone sockets, including head, collar and weapon grip. For baked playback export shared socket transforms using the same frame index, mirroring, clamping and loop rules as the body. Apply visibility and depth per pose. Never read a second clock for equipment. A different silhouette needs new registered art and possibly mesh weights, extra bones or a separate stance.
4. Switch only the texture, portrait and attachments. Avoid mutating shared clip resources. Preserve the action clock, active target, movement, health, damage and hit events. Keep the original as a reversible option. Check idle, walk, run, wind-up, impact, recovery, defeat, sleep, both facings, UI portraits, mid-action switching and persistence. Compare identical frames and validate socket counts and atlas opacity.

### Palette and socket validation

Run from the skill root with Pillow installed. Use the same baked clip for both outfits. Keep the original atlas intact.

```sh
python tools/check_skin.py base.png winter.png --clip fighter.json --sockets sockets.json
```

Omit both flags for an atlas-only check. The clip uses the metadata from `tools/pose-bake.mjs`. The socket file maps model names to actions and each action to an array of numeric rows, one per frame. For example, a row can contain head X, head Y, rotation in radians, collar X and collar Y. Use `--model` to override the clip name. For a map with only a few equipped actions, specify each one explicitly with `--action idle --action walk --action run`.

The command checks exact size and per-pixel alpha, missing tracks, frame counts, row widths and finite coordinates. Use it for matching silhouettes. Separate ornaments can extend the silhouette on their own layers. Apply the body's final screen-boundary correction to each socket. Compare renders to catch incorrect pivot positions, tint spill, UV mistakes and occlusion.

### Whole-library review

Enumerate visible model/action pairs and review one row per pair. Include map idle, hidden transition poses, and the original outfit alongside each variant. Save source backups before modifying registered layers.

1. Inspect each alpha slot alone and reassemble at rest. Compare joint positions to the actual attachment in unmirrored coordinates. Include any arm embedded in the torso and exclude the weapon from arm checks. Inspect extra shoulder stumps and repeated collar tufts. Test full bend with the lining under the arm and outer mantle above it.
2. For a sampled rig run `node tools/audit-rig.mjs rigs.json --fighter` from the skill folder. The file maps model to action to a frame array. Each frame maps joint names to objects with parent and xy fields. The optional fighter flag requires root, pelvis, lumbar, chest, neck, head and bilateral limb chains with L/R suffixes. Use it for matching naming schemes. The script checks topology and finite coordinates. Separately verify that controls actually deform the intended vertices.
3. Disable effects, shadows and overlays. Scan the rendered alpha against the actual baseline across all frames. Record zoom, resolution and contact tolerance. Check each support region independently, including seat, knees, hands, heels and toes. Preserve deliberate airtime. Compare launch, first impact, rebound and settled contact.
4. Review both outfits at matching frames, especially anticipation, hits, maximum flexion, return, closed eyes and loop seams. Validate grip distances, socket counts, skin alpha and in-engine action routing. Report the checks separately from visual sampling. Keep project-specific images and corrections in the project.
