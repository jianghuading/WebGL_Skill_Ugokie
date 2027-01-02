extends Node2D

var clip = load("res://Fighter.res")
var meta = JSON.parse_string(FileAccess.get_file_as_string("res://Fighter.json"))
var names = ["duel"]
var current := 0
var playing := true
var elapsed := 0.0

func _ready() -> void:
    for key in meta.actions:
        if key != "duel":
            names.append(key)
    var view = meta.view
    var factor = minf(1100.0 / view[0], 640.0 / view[1])
    position = Vector2(550, 320 + (view[1] * 0.5 - view[2]) * factor)
    scale = Vector2(factor, -factor)
    update_title()

func update_title() -> void:
    DisplayServer.window_set_title("Ugokie   /   " + names[current] + "   ·   ← →  action   ·   Space  pause")

func _unhandled_key_input(event: InputEvent) -> void:
    if event.is_pressed() and not event.is_echo():
        match event.keycode:
            KEY_SPACE:
                playing = not playing
            KEY_LEFT, KEY_RIGHT:
                current = posmod(current + (1 if event.keycode == KEY_RIGHT else -1), names.size())
                elapsed = 0.0
                update_title()
                queue_redraw()

func _process(delta: float) -> void:
    if playing:
        elapsed = fmod(elapsed + delta, meta.actions[names[current]].seconds)
        queue_redraw()

func _draw() -> void:
    var frames = clip.frames[names[current]]
    var frame = frames[mini(int(elapsed * clip.fps), frames.size() - 1)]
    RenderingServer.canvas_item_add_triangle_array(get_canvas_item(), frame[0], frame[1], frame[3], frame[2], PackedInt32Array(), PackedFloat32Array(), clip.atlas.get_rid())
