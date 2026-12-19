extends CanvasLayer
## Minimal oyun içi ODM HUD (Godot 4.8):
## - Yerel oyuncuya otomatik bağlanır (çok oyunculu uyumlu)
## - Hız, FOV, gaz, durum, aktif chunk sayısı, birlik oyuncu sayısı
## - Fare serbestken (Esc) "Ana Menüye Dön" butonu görünür

var _player: Node
var _world_streamer: Node
var _speed_label: Label
var _fov_label: Label
var _state_label: Label
var _kills_label: Label
var _chunk_label: Label
var _squad_label: Label
var _blades_label: Label
var _combo_label: Label
var _gas_bar: ProgressBar
var _left_lock_dot: ColorRect
var _right_lock_dot: ColorRect
var _feedback_label: Label
var _menu_btn: Button
var _feedback_timer: float = 0.0


func _ready() -> void:
	_build_ui()
	_world_streamer = get_tree().current_scene.get_node_or_null("WorldStreamer")
	NetworkManager.peers_changed.connect(_on_peers_changed)
	_on_peers_changed(NetworkManager.players)
	call_deferred("_bind_local_player")


func _bind_local_player() -> void:
	for node in get_tree().get_nodes_in_group("player"):
		if node.has_method("is_local_player") and bool(node.call("is_local_player")):
			_attach_player(node)
			return
	var fallback := get_tree().get_first_node_in_group("player")
	if fallback != null:
		_attach_player(fallback)


func _attach_player(p: Node) -> void:
	_player = p
	if _player.has_signal("feedback_message") and not _player.is_connected("feedback_message", Callable(self, "_on_feedback")):
		_player.connect("feedback_message", Callable(self, "_on_feedback"))
	if _player.has_signal("kills_changed") and not _player.is_connected("kills_changed", Callable(self, "_on_kills_changed")):
		_player.connect("kills_changed", Callable(self, "_on_kills_changed"))


func _process(delta: float) -> void:
	if _feedback_timer > 0.0:
		_feedback_timer -= delta
		if _feedback_timer <= 0.0:
			_feedback_label.text = ""

	if _player == null or not is_instance_valid(_player):
		_bind_local_player()
		return

	var speed: float = float(_player.call("get_speed"))
	var cam: Camera3D = _player.get_node_or_null("CameraPivot/Camera3D") as Camera3D
	var fov: float = cam.fov if cam != null else 75.0
	var state_text: String = str(_player.call("get_state_name"))
	var gas: float = float(_player.get("gas"))
	var max_gas: float = float(_player.get("max_gas"))

	_speed_label.text = "Hız: %.1f m/s" % speed
	_speed_label.modulate = Color(0.32, 0.92, 0.65) if speed >= 22.0 else Color(0.92, 0.95, 0.98)
	_fov_label.text = "FOV: %.1f°" % fov
	_state_label.text = "Durum: %s" % state_text
	if _blades_label != null and _player.has_method("are_blades_drawn"):
		var drawn: bool = bool(_player.call("are_blades_drawn"))
		_blades_label.text = "Bıçaklar: ÇEKİLİ (X)" if drawn else "Bıçaklar: KINDA (X)"
		_blades_label.modulate = Color(0.75, 0.94, 0.85) if drawn else Color(0.92, 0.78, 0.50)
	if _combo_label != null and _player.has_method("get_combo_step"):
		var cstep: int = int(_player.call("get_combo_step"))
		_combo_label.text = "Kombo: %d / 3 (Sol Tık)" % cstep if cstep > 0 else "Kombo: Hazır (Sol Tık / J)"
		_combo_label.modulate = Color(0.38, 0.96, 0.72) if cstep > 0 else Color(0.72, 0.80, 0.88)
	_gas_bar.max_value = max_gas
	_gas_bar.value = gas

	if _world_streamer != null and _world_streamer.has_method("get_loaded_chunk_count"):
		var streaming_on: bool = bool(_world_streamer.get("enable_chunk_streaming"))
		if streaming_on:
			var loaded: int = int(_world_streamer.call("get_loaded_chunk_count"))
			var queued: int = int(_world_streamer.call("get_pending_queue_count"))
			_chunk_label.text = "Chunk: %d (Kuyruk: %d)" % [loaded, queued]
		else:
			_chunk_label.text = "Harita: Sade Zemin (Streaming kapalı)"

	var l_active: bool = bool(_player.get("left_hook_active"))
	var r_active: bool = bool(_player.get("right_hook_active"))
	var l_ready: bool = bool(_player.get("left_can_hook"))
	var r_ready: bool = bool(_player.get("right_can_hook"))

	_left_lock_dot.color = Color(0.24, 0.92, 0.62) if l_active else (Color(0.95, 0.78, 0.25) if l_ready else Color(0.45, 0.50, 0.56, 0.6))
	_right_lock_dot.color = Color(0.24, 0.92, 0.62) if r_active else (Color(0.95, 0.78, 0.25) if r_ready else Color(0.45, 0.50, 0.56, 0.6))

	# Fare serbest bırakıldığında (Esc) Ana Menü butonunu erişilebilir kıl
	_menu_btn.visible = (Input.mouse_mode != Input.MOUSE_MODE_CAPTURED)


func _on_feedback(text: String, is_success: bool) -> void:
	_feedback_label.text = text
	_feedback_label.modulate = Color(0.34, 0.95, 0.68) if is_success else Color(0.98, 0.44, 0.44)
	_feedback_timer = 2.2


func _on_kills_changed(count: int) -> void:
	_kills_label.text = "Kesilen Titan: %d" % count


func _on_peers_changed(players_dict: Dictionary) -> void:
	if _squad_label == null:
		return
	var total_kills := 0
	for p_info in players_dict.values():
		total_kills += int(p_info.get("kills", 0))
	var mode_tag := "Çevrimiçi" if NetworkManager.is_online() else "Tekli"
	_squad_label.text = "Birlik: %d İzci (%s) · Toplam: %d" % [maxi(1, players_dict.size()), mode_tag, total_kills]


func _build_ui() -> void:
	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)

	# Üst sol telemetri paneli
	var panel := VBoxContainer.new()
	panel.position = Vector2(20, 18)
	panel.add_theme_constant_override("separation", 4)
	root.add_child(panel)

	_state_label = _make_label("Durum: IDLE", 16, Color(0.93, 0.96, 0.99))
	_speed_label = _make_label("Hız: 0.0 m/s", 16, Color(0.93, 0.96, 0.99))
	_fov_label = _make_label("FOV: 75.0°", 14, Color(0.75, 0.82, 0.88))
	_kills_label = _make_label("Kesilen Titan: 0", 14, Color(0.86, 0.90, 0.94))
	_squad_label = _make_label("Birlik: 1 İzci (Tekli) · Toplam: 0", 13, Color(0.55, 0.86, 0.72))
	_chunk_label = _make_label("Harita: Sade Zemin (Streaming kapalı)", 13, Color(0.70, 0.76, 0.82))
	_blades_label = _make_label("Bıçaklar: KINDA (X)", 13, Color(0.92, 0.78, 0.50))
	_combo_label = _make_label("Kombo: Hazır (Sol Tık / J)", 13, Color(0.72, 0.80, 0.88))

	_gas_bar = ProgressBar.new()
	_gas_bar.custom_minimum_size = Vector2(180, 14)
	_gas_bar.value = 100.0
	_gas_bar.show_percentage = false

	var gas_title := _make_label("Gaz Basıncı", 12, Color(0.72, 0.78, 0.84))

	panel.add_child(_state_label)
	panel.add_child(_speed_label)
	panel.add_child(_fov_label)
	panel.add_child(_blades_label)
	panel.add_child(_combo_label)
	panel.add_child(_kills_label)
	panel.add_child(_squad_label)
	panel.add_child(_chunk_label)
	panel.add_child(gas_title)
	panel.add_child(_gas_bar)

	# Merkez nişangah ve sol/sağ kanca göstergeleri
	var center := Control.new()
	center.set_anchors_preset(Control.PRESET_CENTER)
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(center)

	var dot := ColorRect.new()
	dot.size = Vector2(4, 4)
	dot.position = Vector2(-2, -2)
	dot.color = Color(1, 1, 1, 0.92)
	center.add_child(dot)

	_left_lock_dot = ColorRect.new()
	_left_lock_dot.size = Vector2(14, 4)
	_left_lock_dot.position = Vector2(-28, -2)
	_left_lock_dot.color = Color(0.45, 0.50, 0.56, 0.6)
	center.add_child(_left_lock_dot)

	_right_lock_dot = ColorRect.new()
	_right_lock_dot.size = Vector2(14, 4)
	_right_lock_dot.position = Vector2(14, -2)
	_right_lock_dot.color = Color(0.45, 0.50, 0.56, 0.6)
	center.add_child(_right_lock_dot)

	# Geri bildirim yazısı (ense kesildi / hız yetersiz)
	_feedback_label = _make_label("", 22, Color(0.95, 0.98, 1.0))
	_feedback_label.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_feedback_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_feedback_label.offset_left = -300
	_feedback_label.offset_right = 300
	_feedback_label.offset_top = -120
	_feedback_label.offset_bottom = -80
	root.add_child(_feedback_label)

	# Alt sol kontrol ipucu
	var hint := _make_label("WASD Koş  ·  Sol Tık/J 3'lü Kombo  ·  Q/E (Sağ Tık) Kanca  ·  Shift/Space Gaz  ·  X/1 Bıçak Çek/Koy  ·  F Kasırga Bitirici  ·  R Sıfırla  ·  Esc Menü", 13, Color(0.84, 0.88, 0.92, 0.82))
	hint.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	hint.offset_left = 20
	hint.offset_right = 1120
	hint.offset_top = -36
	hint.offset_bottom = -12
	root.add_child(hint)

	_ignore_mouse_recursive(root)

	# Üst sağ "Ana Menüye Dön" butonu (yalnızca imleç serbestken görünür, oyun içi fareyi engellemez)
	_menu_btn = Button.new()
	_menu_btn.text = "Ana Menüye Dön"
	_menu_btn.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	_menu_btn.offset_left = -180
	_menu_btn.offset_right = -20
	_menu_btn.offset_top = 18
	_menu_btn.offset_bottom = 52
	_menu_btn.visible = false
	_menu_btn.pressed.connect(func() -> void: NetworkManager.leave_to_menu())
	root.add_child(_menu_btn)


func _ignore_mouse_recursive(node: Node) -> void:
	if node is Control:
		node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for child in node.get_children():
		_ignore_mouse_recursive(child)


func _make_label(text: String, font_size: int, color: Color) -> Label:
	var lbl := Label.new()
	lbl.text = text
	lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	lbl.add_theme_font_size_override("font_size", font_size)
	lbl.add_theme_color_override("font_color", color)
	lbl.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.65))
	lbl.add_theme_constant_override("shadow_offset_x", 1)
	lbl.add_theme_constant_override("shadow_offset_y", 1)
	return lbl
