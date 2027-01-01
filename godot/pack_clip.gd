# ugokie bake の結果（.mesh と .png）を、ゲームが読む 1 つの Resource にまとめる。
#   godot --headless --path PROJECT --script pack_clip.gd -- NAME.mesh NAME.png NAME.res res://clip.gd
# できる Resource の中身：
#   frames：動作名 → フレームの配列。1 フレームは [添字, xy, uv, 色] で、そのまま canvas_item_add_triangle_array に渡せる
#   atlas ：テクスチャ
extends SceneTree

func _initialize() -> void:
	var problem := pack(OS.get_cmdline_user_args())
	if problem != "":
		printerr("ERROR: " + problem)
	quit(1 if problem != "" else 0)

func pack(args: PackedStringArray) -> String:
	if args.size() not in [4,5]:
		return "expected NAME.mesh NAME.png NAME.res res://script.gd"
	var script = load(args[3]) if ResourceLoader.exists(args[3]) else null
	if not script is GDScript:
		return "cannot load the script %s" % args[3]
	var clip = script.new()
	if not clip is Resource or not "frames" in clip or not "atlas" in clip:
		return "%s must extend Resource and export \"frames\" and \"atlas\"" % args[3]
	var frames := read_mesh(args[0])
	if frames.is_empty():
		return "cannot read %s" % args[0]
	var atlas := read_atlas(args[1])
	if atlas == null:
		return "cannot read %s" % args[1]
	if args.size() == 5:
		if not "fps" in clip or not args[4].is_valid_float() or float(args[4]) <= 0:
			return "expected a positive fps and an exported fps property"
		clip.fps = float(args[4])
	clip.frames = frames
	clip.atlas = atlas
	var failed := ResourceSaver.save(clip, ProjectSettings.localize_path(args[2]), ResourceSaver.FLAG_COMPRESS)
	if failed != OK:
		return "cannot save %s: %s" % [args[2], error_string(failed)]
	print("[packed] %d actions, texture %s" % [frames.size(), atlas.resource_path if atlas.resource_path != "" else "embedded"])
	return ""

func read_atlas(path: String) -> Texture2D:
	var inside := ProjectSettings.localize_path(path)
	if inside.begins_with("res://"):
		return load(inside) as Texture2D  # 参照だけを保存するので、png を差し替えられる
	var image := Image.load_from_file(path)
	if image == null:
		return null
	var texture := PortableCompressedTexture2D.new()
	texture.keep_compressed_buffer = true  # これがないと、保存したファイルに絵が入らない
	texture.create_from_image(image, PortableCompressedTexture2D.COMPRESSION_MODE_LOSSLESS)
	return texture

func read_mesh(path: String) -> Dictionary:
	var data := FileAccess.get_file_as_bytes(path)
	if data.size() < 8 or data.slice(0, 4).get_string_from_ascii() != "UGMS":
		return {}
	var start := 8 + data.decode_u32(4)
	var table: Dictionary = JSON.parse_string(data.slice(8, start).get_string_from_utf8())
	var out := {}
	for action in table:
		var list := []
		for entry in table[action]:
			var at := start + int(entry[0])
			var count := int(entry[1])
			var xy := data.slice(at, at + count * 8).to_vector2_array()
			var uv := data.slice(at + count * 8, at + count * 16).to_vector2_array()
			var colors := PackedColorArray()
			colors.resize(count)
			for i in count:
				var c := at + count * 16 + i * 4
				colors[i] = Color8(data[c], data[c + 1], data[c + 2], data[c + 3])
			var indices := PackedInt32Array()
			indices.resize(int(entry[2]))
			for i in indices.size():
				indices[i] = data.decode_u16(at + count * 20 + i * 2)
			list.append([indices, xy, uv, colors])
		out[action] = list
	return out
