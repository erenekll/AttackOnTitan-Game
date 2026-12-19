extends Node
## Otomatik InputMap kurucu (Autoload - Godot 4.8).
## Proje açıldığında tüm kontrollerin eksiksiz tanımlanmasını garanti eder.


func _enter_tree() -> void:
	_ensure_key_action("move_forward", [KEY_W, KEY_UP])
	_ensure_key_action("move_back", [KEY_S, KEY_DOWN])
	_ensure_key_action("move_left", [KEY_A, KEY_LEFT])
	_ensure_key_action("move_right", [KEY_D, KEY_RIGHT])
	_ensure_key_action("jump", [KEY_SPACE])
	_ensure_key_action("boost", [KEY_SHIFT])
	_ensure_key_action("slash", [KEY_F])
	_ensure_key_action("toggle_blades", [KEY_X, KEY_1])
	_ensure_key_action("reset_scene", [KEY_R])
	_ensure_key_action("toggle_mouse", [KEY_ESCAPE, KEY_TAB])

	_ensure_key_action("hook_left", [KEY_Q])
	_ensure_key_and_mouse_action("attack_combo", [KEY_J, KEY_C], [MOUSE_BUTTON_LEFT])
	_ensure_key_and_mouse_action("hook_right", [KEY_E], [MOUSE_BUTTON_RIGHT])
	_ensure_mouse_button_on_action("slash", MOUSE_BUTTON_MIDDLE)

	# Eren Savaş Titanı (Attack Titan) dönüşüm ve yetenek tuşları
	_ensure_key_action("transform_titan", [KEY_T])
	_ensure_key_action("titan_smash", [KEY_E])
	_ensure_key_action("titan_roar", [KEY_Q])


func _ensure_key_action(action_name: StringName, keycodes: Array) -> void:
	if not InputMap.has_action(action_name):
		InputMap.add_action(action_name)

	for code in keycodes:
		if not _action_has_key(action_name, code):
			var event := InputEventKey.new()
			event.physical_keycode = code
			InputMap.action_add_event(action_name, event)


func _ensure_key_and_mouse_action(action_name: StringName, keycodes: Array, mouse_buttons: Array) -> void:
	_ensure_key_action(action_name, keycodes)
	for button in mouse_buttons:
		_ensure_mouse_button_on_action(action_name, button)


func _ensure_mouse_button_on_action(action_name: StringName, button_index: int) -> void:
	if not InputMap.has_action(action_name):
		InputMap.add_action(action_name)
	for ev in InputMap.action_get_events(action_name):
		if ev is InputEventMouseButton and ev.button_index == button_index:
			return
	var mouse_event := InputEventMouseButton.new()
	mouse_event.button_index = button_index
	InputMap.action_add_event(action_name, mouse_event)


func _action_has_key(action_name: StringName, keycode: int) -> bool:
	for ev in InputMap.action_get_events(action_name):
		if ev is InputEventKey and (ev.physical_keycode == keycode or ev.keycode == keycode):
			return true
	return false
