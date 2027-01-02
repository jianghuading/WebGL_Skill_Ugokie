extends SceneTree

func _initialize() -> void:
    var clip = load("res://Fighter.res")
    var meta = JSON.parse_string(FileAccess.get_file_as_string("res://Fighter.json"))
    if not clip or not meta or clip.fps != meta.fps or not clip.atlas:
        quit(1)
        return
    for action in meta.actions:
        var frames = clip.frames.get(action, [])
        if frames.size() != int(meta.actions[action].frames):
            quit(2)
            return
        for frame in frames:
            if frame[1].size() != frame[2].size() or frame[1].size() != frame[3].size():
                quit(3)
                return
            for vertex in frame[0]:
                if vertex < 0 or vertex >= frame[1].size():
                    quit(4)
                    return
        print(action, " ", frames.size())
    print('Verified all actions')
    quit()
