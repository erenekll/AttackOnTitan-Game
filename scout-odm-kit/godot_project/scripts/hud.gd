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
var _kasirga_label: Label
var _kasirga_bar: ProgressBar
var _speed_lines_overlay: Control
var _left_lock_dot: ColorRect
var _right_lock_dot: ColorRect
var _feedback_label: Label
var _menu_btn: Button
var _flash_rect: ColorRect
var _form_label: Label
var _titan_skill_label: Label
var _hint_label: Label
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

	if _kasirga_label != null and _kasirga_bar != null:
		var k_phase: String = str(_player.call("get_kasirga_phase")) if _player.has_method("get_kasirga_phase") else "IDLE"
		var k_torque: float = float(_player.call("get_kasirga_torque")) if _player.has_method("get_kasirga_torque") else 0.0
		var k_pct: float = clampf(k_torque * 100.0, 0.0, 100.0)
		_kasirga_bar.value = k_pct
		_kasirga_label.text = "Kasırga Torku: %s (%.0f%%)" % [k_phase, k_pct]
		if k_phase == "OVERDRIVE":
			_kasirga_label.modulate = Color(0.45, 1.0, 0.88)
		elif k_phase == "ACCEL" or k_phase == "WINDUP":
			_kasirga_label.modulate = Color(0.98, 0.84, 0.42)
		elif k_phase == "DECAY":
			_kasirga_label.modulate = Color(0.68, 0.84, 0.98)
		else:
			_kasirga_label.modulate = Color(0.72, 0.78, 0.84)

	if _flash_rect != null and _player.has_method("get_transform_flash_alpha"):
		var fa: float = float(_player.call("get_transform_flash_alpha"))
		_flash_rect.color = Color(1.0, 0.90, 0.35, clampf(fa, 0.0, 0.95))
		_flash_rect.visible = fa > 0.02

	var titan_on: bool = _player.has_method("is_titan_form") and bool(_player.call("is_titan_form"))
	if _form_label != null:
		if titan_on:
			_form_label.text = "FORM: EREN SAVAŞ TİTANI (15m)"
			_form_label.modulate = Color(0.45, 1.0, 0.56)
		else:
			var jp: bool = _player.has_method("is_jetpack_active") and bool(_player.call("is_jetpack_active"))
			_form_label.text = "FORM: İZCİ (JETPACK AKTİF)" if jp else "FORM: İZCİ (T: Savaş Titanı)"
			_form_label.modulate = Color(0.72, 0.94, 1.0) if jp else Color(0.86, 0.90, 0.94)

	if _titan_skill_label != null:
		_titan_skill_label.visible = titan_on
		if titan_on and _player.has_method("get_titan_hud_state"):
			var ts: Dictionary = _player.call("get_titan_hud_state")
			var stam: float = float(ts.get("stamina", 100.0))
			var max_stam: float = float(ts.get("max_stamina", 100.0))
			_gas_bar.max_value = max_stam
			_gas_bar.value = stam
			_titan_skill_label.text = "Yetenek: %s | E CD: %.1fs | Q CD: %.1fs" % [
				str(ts.get("skill", "IDLE")),
				float(ts.get("smash_cd", 0.0)),
				float(ts.get("roar_cd", 0.0)),
			]
	if _hint_label != null:
		_hint_label.text = (
			"WASD Yürü  ·  Shift Ağır Koşu/Çiğneme  ·  Sol Tık/J 3'lü Yumruk  ·  E Sertleşme Yumruğu  ·  Q Savaş Kükremesi  ·  T Çıkış"
			if titan_on else
			"WASD Koş  ·  Space Basılı: Gaz Jetpack  ·  Sol Tık/J Kombo  ·  Q/E Kanca  ·  F Basılı: Kasırga  ·  T Savaş Titanı  ·  R Sıfırla"
		)

	if _speed_lines_overlay != null:
		var sl: float = float(_player.call("get_speed_line_intensity")) if _player.has_method("get_speed_line_intensity") else 0.0
		_speed_lines_overlay.set_meta("intensity", clampf(sl, 0.0, 1.0))
		_speed_lines_overlay.visible = sl > 0.02
		if _speed_lines_overlay.visible:
			_speed_lines_overlay.queue_redraw()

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


func _draw_speed_lines() -> void:
	if _speed_lines_overlay == null:
		return
	var intensity: float = float(_speed_lines_overlay.get_meta("intensity", 0.0))
	if intensity <= 0.02:
		return
	var rect_size: Vector2 = _speed_lines_overlay.size
	var center: Vector2 = rect_size * 0.5
	var outer_r: float = center.length() * 1.05
	var inner_r: float = minf(rect_size.x, rect_size.y) * lerpf(0.52, 0.28, intensity)
	var line_count: int = int(lerpf(12.0, 32.0, intensity))
	var phase: float = float(Time.get_ticks_msec()) * 0.015
	for i in range(line_count):
		var a: float = (float(i) / float(line_count)) * TAU + sin(phase + float(i) * 1.7) * 0.06
		var dir := Vector2(cos(a), sin(a))
		var alpha: float = (0.14 + 0.34 * intensity) * (0.55 + 0.45 * absf(sin(float(i) * 3.1 + phase)))
		var col := Color(0.75, 0.98, 0.92, alpha) if intensity > 0.72 else Color(0.92, 0.97, 1.0, alpha)
		_speed_lines_overlay.draw_line(center + dir * inner_r, center + dir * outer_r, col, 1.5 + intensity * 1.6)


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

	# Radial speed-line katmanı (Kasırga ivmelenme / overdrive)
	_speed_lines_overlay = Control.new()
	_speed_lines_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_speed_lines_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_speed_lines_overlay.visible = false
	_speed_lines_overlay.draw.connect(_draw_speed_lines)
	root.add_child(_speed_lines_overlay)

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

	_kasirga_label = _make_label("Kasırga Torku: IDLE (0%)", 12, Color(0.72, 0.78, 0.84))
	_kasirga_bar = ProgressBar.new()
	_kasirga_bar.custom_minimum_size = Vector2(180, 10)
	_kasirga_bar.max_value = 100.0
	_kasirga_bar.value = 0.0
	_kasirga_bar.show_percentage = false

	_form_label = _make_label("FORM: İZCİ (T: Savaş Titanı)", 14, Color(0.86, 0.90, 0.94))
	_titan_skill_label = _make_label("Yetenek: IDLE | E CD: 0.0s | Q CD: 0.0s", 13, Color(0.45, 1.0, 0.56))
	_titan_skill_label.visible = false

	var gas_title := _make_label("Gaz Basıncı / Titan Enerjisi", 12, Color(0.72, 0.78, 0.84))

	panel.add_child(_form_label)
	panel.add_child(_state_label)
	panel.add_child(_speed_label)
	panel.add_child(_fov_label)
	panel.add_child(_blades_label)
	panel.add_child(_combo_label)
	panel.add_child(_titan_skill_label)
	panel.add_child(_kills_label)
	panel.add_child(_squad_label)
	panel.add_child(_chunk_label)
	panel.add_child(gas_title)
	panel.add_child(_gas_bar)
	panel.add_child(_kasirga_label)
	panel.add_child(_kasirga_bar)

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
	_hint_label = _make_label("WASD Koş  ·  Space Basılı: Gaz Jetpack  ·  Sol Tık/J Kombo  ·  Q/E Kanca  ·  F Basılı: Kasırga  ·  T Savaş Titanı  ·  R Sıfırla", 13, Color(0.84, 0.88, 0.92, 0.82))
	_hint_label.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_hint_label.offset_left = 20
	_hint_label.offset_right = 1180
	_hint_label.offset_top = -36
	_hint_label.offset_bottom = -12
	root.add_child(_hint_label)

	# Dönüşüm tam ekran altın/beyaz parıltı katmanı
	_flash_rect = ColorRect.new()
	_flash_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	_flash_rect.color = Color(1.0, 0.90, 0.35, 0.0)
	_flash_rect.visible = false
	_flash_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_flash_rect)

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
