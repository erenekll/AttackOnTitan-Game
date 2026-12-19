extends Control
## Attack on Titan (Shiganshina) temalı ana menü arayüzü (Godot 4.8).
## Tek oyunculu, Host/Join çok oyunculu, Titan sayısı, seed ve chunk ayarları içerir.

var _name_edit: LineEdit
var _ip_edit: LineEdit
var _port_spin: SpinBox
var _titan_spin: SpinBox
var _seed_spin: SpinBox
var _radius_spin: SpinBox
var _status_label: Label
var _settings_panel: PanelContainer
var _mp_panel: PanelContainer
var _char_panel: PanelContainer
var _char_form: String = "titan" # "human" or "titan"
var _char_info_box: VBoxContainer
var _selected_shifter: String = "attack"

const SHIFTER_DATA := {
	"attack": {
		"human": "Eren Yeager",
		"titan": "Savaş Titanı (15m)",
		"hp": "1.750",
		"armor": "%25",
		"speed": "Yüksek",
		"stamina": "100",
		"nape": "Standart ense — sertleşmeyle geçici koruma",
		"human_skills": ["Sol Tık: İkili Bıçak Kombo", "Q/E: ODM Çift Kanca", "F: Kasırga Bitirici", "T: Sarı Yıldırım Dönüşümü"],
		"titan_skills": ["Sol Tık: 3'lü Yumruk Kombo", "E: Sertleşmiş Kristal Yumruk", "Q: Savaş Kükremesi", "Shift: Ağır Koşu / Çiğneme"],
		"accent": Color(0.29, 1.0, 0.53),
	},
	"beast": {
		"human": "Zeke Yeager",
		"titan": "Canavar Titan (17m)",
		"hp": "1.800",
		"armor": "%15",
		"speed": "Orta-Düşük",
		"stamina": "120",
		"nape": "Uzun kollar arkayı kısmen korur",
		"human_skills": ["Sol Tık: Taktik Bıçak", "Q/E: ODM Kanca", "Space: Gaz Jetpack", "T: 17m Dönüşüm"],
		"titan_skills": ["Sol Tık: Geniş Süpürme", "E: Kaya Yağmuru (Saçma)", "Q: Komuta Kükremesi", "R: Hassas Tekli Atış"],
		"accent": Color(0.88, 0.66, 0.30),
	},
	"armored": {
		"human": "Reiner Braun",
		"titan": "Zırhlı Titan (15m)",
		"hp": "2.600",
		"armor": "%75 (Kırılabilir Plaka)",
		"speed": "Orta (Hücumda Çok Yüksek)",
		"stamina": "95",
		"nape": "Zırh plakaları kırılmadan düşük hasar alır",
		"human_skills": ["Sol Tık: Ağır Kesim", "Q/E: ODM Kanca", "Space: Gaz Jetpack", "T: 15m Dönüşüm"],
		"titan_skills": ["Sol Tık: Ağır Zırh Yumruğu", "E/Shift: Koçbaşı Hücumu", "Q: Zırh Dökme (Faz 2: Hız +%45)", "Shift: Ağır Koşu"],
		"accent": Color(0.89, 0.78, 0.47),
	},
	"female": {
		"human": "Annie Leonhart",
		"titan": "Dişi Titan (14m)",
		"hp": "1.900",
		"armor": "%30 (Kristalleşmede %95)",
		"speed": "Çok Yüksek",
		"stamina": "135",
		"nape": "Ense kristallenebilir (Geçici dokunulmazlık)",
		"human_skills": ["Sol Tık: Hızlı Çift Kesim", "Q/E: Çevik Kanca", "Space: Gaz Jetpack", "T: 14m Dönüşüm"],
		"titan_skills": ["Sol Tık: 4'lü Dövüş Sanatları", "E: Kristalize Koruma (%95)", "Q: Çekim Çığlığı", "Shift: Akrobatik Sıçrama"],
		"accent": Color(0.41, 0.84, 1.0),
	},
	"colossal": {
		"human": "Bertholdt Hoover",
		"titan": "Devasa Titan (60m)",
		"hp": "5.000",
		"armor": "%50",
		"speed": "Çok Düşük",
		"stamina": "75",
		"nape": "Sadece aşırı yüksek ODM rotalarıyla ulaşılabilir",
		"human_skills": ["Sol Tık: Savunma Kesimi", "Q/E: ODM Kanca", "Space: Gaz Jetpack", "T: Nükleer Dönüşüm"],
		"titan_skills": ["Sol Tık: Yıkıcı El Süpürmesi", "E: Kavurucu Buhar Kalkanı", "Q: Deprem Adımı", "Shift: Ağır İlerleyiş"],
		"accent": Color(1.0, 0.41, 0.24),
	},
}


func _ready() -> void:
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	_build_background()
	_build_layout()
	NetworkManager.connection_status_changed.connect(_on_status_changed)


func _build_background() -> void:
	var bg := ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = Color(0.055, 0.068, 0.078, 1.0)
	add_child(bg)

	# Atmosferik Shiganshina sur silueti ve sıcak ufuk çizgisi (prosedürel çizim)
	var backdrop := _MenuBackdrop.new()
	backdrop.set_anchors_preset(Control.PRESET_FULL_RECT)
	backdrop.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(backdrop)


func _build_layout() -> void:
	var margin := MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	margin.add_theme_constant_override("margin_left", 72)
	margin.add_theme_constant_override("margin_right", 72)
	margin.add_theme_constant_override("margin_top", 56)
	margin.add_theme_constant_override("margin_bottom", 48)
	add_child(margin)

	var hbox := HBoxContainer.new()
	hbox.add_theme_constant_override("separation", 56)
	margin.add_child(hbox)

	# Sol sütun: Başlık + Keşif Birliği amblemi + Ana Butonlar
	var left := VBoxContainer.new()
	left.custom_minimum_size = Vector2(440, 0)
	left.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	left.add_theme_constant_override("separation", 14)
	hbox.add_child(left)

	var emblem_row := HBoxContainer.new()
	emblem_row.add_theme_constant_override("separation", 14)
	left.add_child(emblem_row)

	var crest := _ScoutCrest.new()
	crest.custom_minimum_size = Vector2(48, 56)
	emblem_row.add_child(crest)

	var title_stack := VBoxContainer.new()
	title_stack.add_theme_constant_override("separation", 2)
	emblem_row.add_child(title_stack)

	var eyebrow := _make_label("SHIGANSHINA BÖLGESİ · SUR MARİA", 12, Color(0.32, 0.78, 0.58))
	var heading := _make_label("SHINGEKI: KANATLAR", 42, Color(0.95, 0.96, 0.97))
	title_stack.add_child(eyebrow)
	title_stack.add_child(heading)

	var subtitle := _make_label(
		"Çok oyunculu 3D ODM Gear prototipi · Modüler 50m sur ve chunk akışlı şehir haritası",
		14,
		Color(0.68, 0.73, 0.78)
	)
	subtitle.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	left.add_child(subtitle)

	var spacer := Control.new()
	spacer.custom_minimum_size = Vector2(0, 12)
	left.add_child(spacer)

	var play_btn := _make_menu_button("TEK OYUNCULU BAŞLAT", true)
	play_btn.pressed.connect(_on_singleplayer_pressed)
	left.add_child(play_btn)

	var char_btn := _make_menu_button("KARAKTER SEÇ (İNSAN / TİTAN)", false)
	char_btn.pressed.connect(_toggle_char_panel)
	left.add_child(char_btn)

	var mp_btn := _make_menu_button("ÇOK OYUNCULU (HOST / KATIL)", false)
	mp_btn.pressed.connect(_toggle_mp_panel)
	left.add_child(mp_btn)

	var settings_btn := _make_menu_button("HARİTA VE DEV AYARLARI", false)
	settings_btn.pressed.connect(_toggle_settings_panel)
	left.add_child(settings_btn)

	var quit_btn := _make_menu_button("ÇIKIŞ", false)
	quit_btn.pressed.connect(func() -> void: get_tree().quit())
	left.add_child(quit_btn)

	_status_label = _make_label("", 13, Color(0.45, 0.85, 0.66))
	_status_label.custom_minimum_size = Vector2(0, 22)
	left.add_child(_status_label)

	var footer_hint := _make_label(
		"Godot 4.8 · Sol/Sağ Tık (Q/E) Kanca · Shift/Space Gaz · F Dönerek Kesme · Esc İmleç",
		12,
		Color(0.48, 0.54, 0.60)
	)
	left.add_child(footer_hint)

	# Sağ sütun: Açılır Çok Oyunculu & Ayar Panelleri
	var right := VBoxContainer.new()
	right.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	right.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	right.add_theme_constant_override("separation", 18)
	hbox.add_child(right)

	_selected_shifter = NetworkManager.selected_shifter_id
	_char_panel = _build_char_panel()
	_char_panel.visible = true
	right.add_child(_char_panel)

	_mp_panel = _build_mp_panel()
	_mp_panel.visible = false
	right.add_child(_mp_panel)

	_settings_panel = _build_settings_panel()
	_settings_panel.visible = false
	right.add_child(_settings_panel)


func _build_mp_panel() -> PanelContainer:
	var panel := _make_card_panel()
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 12)
	panel.add_child(box)

	box.add_child(_make_label("ÇOK OYUNCULU BİRLİK (ENet UDP)", 15, Color(0.92, 0.94, 0.96)))

	box.add_child(_make_label("İzci Adı", 12, Color(0.68, 0.74, 0.80)))
	_name_edit = LineEdit.new()
	_name_edit.text = NetworkManager.local_player_name
	_name_edit.placeholder_text = "Örn: Eren, Levi, Mikasa"
	box.add_child(_name_edit)

	var addr_row := HBoxContainer.new()
	addr_row.add_theme_constant_override("separation", 10)
	box.add_child(addr_row)

	var ip_col := VBoxContainer.new()
	ip_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ip_col.add_child(_make_label("Sunucu IP", 12, Color(0.68, 0.74, 0.80)))
	_ip_edit = LineEdit.new()
	_ip_edit.text = "127.0.0.1"
	ip_col.add_child(_ip_edit)
	addr_row.add_child(ip_col)

	var port_col := VBoxContainer.new()
	port_col.custom_minimum_size = Vector2(120, 0)
	port_col.add_child(_make_label("Port", 12, Color(0.68, 0.74, 0.80)))
	_port_spin = SpinBox.new()
	_port_spin.min_value = 1024
	_port_spin.max_value = 65535
	_port_spin.value = NetworkManager.DEFAULT_PORT
	port_col.add_child(_port_spin)
	addr_row.add_child(port_col)

	var btn_row := HBoxContainer.new()
	btn_row.add_theme_constant_override("separation", 10)
	box.add_child(btn_row)

	var host_btn := _make_menu_button("SUNUCU KUR (HOST)", true)
	host_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	host_btn.pressed.connect(_on_host_pressed)
	btn_row.add_child(host_btn)

	var join_btn := _make_menu_button("SUNUCUYA KATIL", false)
	join_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	join_btn.pressed.connect(_on_join_pressed)
	btn_row.add_child(join_btn)

	return panel


func _build_settings_panel() -> PanelContainer:
	var panel := _make_card_panel()
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 12)
	panel.add_child(box)

	box.add_child(_make_label("SHIGANSHINA HARİTA & DEV AYARLARI", 15, Color(0.92, 0.94, 0.96)))

	var titan_row := HBoxContainer.new()
	titan_row.add_child(_make_label("Dev (Titan) Sayısı", 13, Color(0.76, 0.82, 0.87)))
	var t_sp := Control.new()
	t_sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	titan_row.add_child(t_sp)
	_titan_spin = SpinBox.new()
	_titan_spin.min_value = 3
	_titan_spin.max_value = 24
	_titan_spin.value = NetworkManager.selected_titan_count
	titan_row.add_child(_titan_spin)
	box.add_child(titan_row)

	var seed_row := HBoxContainer.new()
	seed_row.add_child(_make_label("Harita Seed Değeri", 13, Color(0.76, 0.82, 0.87)))
	var s_sp := Control.new()
	s_sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	seed_row.add_child(s_sp)
	_seed_spin = SpinBox.new()
	_seed_spin.min_value = 1
	_seed_spin.max_value = 99999
	_seed_spin.value = NetworkManager.map_seed
	seed_row.add_child(_seed_spin)
	box.add_child(seed_row)

	var radius_row := HBoxContainer.new()
	radius_row.add_child(_make_label("Aktif Chunk Yarıçapı (FPS)", 13, Color(0.76, 0.82, 0.87)))
	var r_sp := Control.new()
	r_sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	radius_row.add_child(r_sp)
	_radius_spin = SpinBox.new()
	_radius_spin.min_value = 2
	_radius_spin.max_value = 6
	_radius_spin.value = NetworkManager.active_chunk_radius
	radius_row.add_child(_radius_spin)
	box.add_child(radius_row)

	var tip := _make_label(
		"Not: Chunk yükleme kuyruklu ve MultiMeshInstance3D tabanlıdır; yüksek dev sayısında bile FPS korunur.",
		12,
		Color(0.56, 0.62, 0.68)
	)
	tip.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(tip)

	return panel


func _sync_preferences() -> void:
	if _name_edit != null and not _name_edit.text.strip_edges().is_empty():
		NetworkManager.local_player_name = _name_edit.text.strip_edges()
	if _titan_spin != null:
		NetworkManager.selected_titan_count = int(_titan_spin.value)
	if _seed_spin != null:
		NetworkManager.map_seed = int(_seed_spin.value)
	if _radius_spin != null:
		NetworkManager.active_chunk_radius = int(_radius_spin.value)


func _on_singleplayer_pressed() -> void:
	_sync_preferences()
	NetworkManager.start_singleplayer()


func _on_host_pressed() -> void:
	_sync_preferences()
	NetworkManager.host_game(int(_port_spin.value))


func _on_join_pressed() -> void:
	_sync_preferences()
	NetworkManager.join_game(_ip_edit.text, int(_port_spin.value))


func _build_char_panel() -> PanelContainer:
	var panel := _make_card_panel()
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 10)
	panel.add_child(box)

	box.add_child(_make_label("KARAKTER SEÇİMİ — 5 SHIFTER TİTAN", 15, Color(0.92, 0.94, 0.96)))

	var roster_row := HBoxContainer.new()
	roster_row.add_theme_constant_override("separation", 6)
	box.add_child(roster_row)
	for sid: String in ["attack", "beast", "armored", "female", "colossal"]:
		var d: Dictionary = SHIFTER_DATA[sid]
		var b := _make_menu_button(str(d["human"]).split(" ")[0], false)
		b.custom_minimum_size = Vector2(0, 34)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.pressed.connect(func() -> void:
			_selected_shifter = sid
			NetworkManager.selected_shifter_id = sid
			_refresh_char_info()
		)
		roster_row.add_child(b)

	var toggle_row := HBoxContainer.new()
	toggle_row.add_theme_constant_override("separation", 8)
	box.add_child(toggle_row)
	var human_btn := _make_menu_button("İNSAN FORMU", false)
	human_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	human_btn.custom_minimum_size = Vector2(0, 34)
	human_btn.pressed.connect(func() -> void:
		_char_form = "human"
		_refresh_char_info()
	)
	var titan_btn := _make_menu_button("TİTAN FORMU", true)
	titan_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	titan_btn.custom_minimum_size = Vector2(0, 34)
	titan_btn.pressed.connect(func() -> void:
		_char_form = "titan"
		_refresh_char_info()
	)
	toggle_row.add_child(human_btn)
	toggle_row.add_child(titan_btn)

	_char_info_box = VBoxContainer.new()
	_char_info_box.add_theme_constant_override("separation", 5)
	box.add_child(_char_info_box)
	_refresh_char_info()
	return panel


func _refresh_char_info() -> void:
	if _char_info_box == null:
		return
	for c in _char_info_box.get_children():
		c.queue_free()
	var d: Dictionary = SHIFTER_DATA.get(_selected_shifter, SHIFTER_DATA["attack"])
	var accent: Color = d["accent"]
	var title := str(d["human"]) if _char_form == "human" else str(d["titan"])
	var form_tag := "İNSAN FORMU · KEŞİF BİRLİĞİ" if _char_form == "human" else "TİTAN FORMU · SHIFTER"
	_char_info_box.add_child(_make_label(form_tag, 11, accent))
	_char_info_box.add_child(_make_label(title, 22, Color(0.95, 0.96, 0.98)))
	_char_info_box.add_child(_make_label(
		"HP: %s  |  Zırh: %s  |  Hız: %s  |  Stamina: %s" % [d["hp"], d["armor"], d["speed"], d["stamina"]],
		12,
		Color(0.80, 0.85, 0.90)
	))
	_char_info_box.add_child(_make_label("Ense: %s" % d["nape"], 12, Color(0.68, 0.74, 0.80)))
	var skills: Array = d["human_skills"] if _char_form == "human" else d["titan_skills"]
	_char_info_box.add_child(_make_label("YETENEKLER:", 11, accent))
	for sk in skills:
		_char_info_box.add_child(_make_label("• %s" % str(sk), 12, Color(0.88, 0.92, 0.96)))


func _toggle_char_panel() -> void:
	_char_panel.visible = true
	_mp_panel.visible = false
	_settings_panel.visible = false


func _toggle_mp_panel() -> void:
	_mp_panel.visible = true
	_char_panel.visible = false
	_settings_panel.visible = false


func _toggle_settings_panel() -> void:
	_settings_panel.visible = not _settings_panel.visible
	_mp_panel.visible = false
	_char_panel.visible = not _settings_panel.visible


func _on_status_changed(message: String, is_error: bool) -> void:
	_status_label.text = message
	_status_label.add_theme_color_override(
		"font_color",
		Color(0.95, 0.42, 0.42) if is_error else Color(0.38, 0.84, 0.63)
	)


func _make_card_panel() -> PanelContainer:
	var panel := PanelContainer.new()
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.085, 0.105, 0.125, 0.90)
	style.border_color = Color(0.24, 0.30, 0.35, 0.85)
	style.set_border_width_all(1)
	style.set_corner_radius_all(8)
	style.content_margin_left = 24
	style.content_margin_right = 24
	style.content_margin_top = 22
	style.content_margin_bottom = 22
	panel.add_theme_stylebox_override("panel", style)
	return panel


func _make_menu_button(label_text: String, primary: bool) -> Button:
	var btn := Button.new()
	btn.text = label_text
	btn.custom_minimum_size = Vector2(0, 46)
	btn.alignment = HORIZONTAL_ALIGNMENT_LEFT if not primary else HORIZONTAL_ALIGNMENT_CENTER
	btn.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND

	var normal := StyleBoxFlat.new()
	normal.bg_color = Color(0.22, 0.60, 0.44, 1.0) if primary else Color(0.11, 0.135, 0.16, 0.88)
	normal.border_color = Color(0.32, 0.78, 0.58, 1.0) if primary else Color(0.25, 0.31, 0.36, 0.85)
	normal.set_border_width_all(1)
	normal.set_corner_radius_all(6)
	normal.content_margin_left = 18
	normal.content_margin_right = 18

	var hover := normal.duplicate() as StyleBoxFlat
	hover.bg_color = Color(0.28, 0.70, 0.52, 1.0) if primary else Color(0.16, 0.20, 0.24, 0.95)
	hover.border_color = Color(0.55, 0.92, 0.76, 1.0)

	btn.add_theme_stylebox_override("normal", normal)
	btn.add_theme_stylebox_override("hover", hover)
	btn.add_theme_stylebox_override("pressed", hover)
	btn.add_theme_font_size_override("font_size", 14)
	btn.add_theme_color_override(
		"font_color",
		Color(0.05, 0.08, 0.07) if primary else Color(0.90, 0.93, 0.96)
	)
	btn.add_theme_color_override(
		"font_hover_color",
		Color(0.03, 0.06, 0.05) if primary else Color(0.98, 0.99, 1.0)
	)
	return btn


func _make_label(text: String, font_size: int, color: Color) -> Label:
	var lbl := Label.new()
	lbl.text = text
	lbl.add_theme_font_size_override("font_size", font_size)
	lbl.add_theme_color_override("font_color", color)
	return lbl


class _MenuBackdrop extends Control:
	func _draw() -> void:
		var w := size.x
		var h := size.y
		# Sıcak gün batımı ufuk şeridi
		draw_rect(Rect2(0, h * 0.56, w, h * 0.44), Color(0.10, 0.08, 0.07, 0.55))
		draw_rect(Rect2(0, h * 0.50, w, h * 0.08), Color(0.45, 0.24, 0.14, 0.18))
		# 50m Sur Maria silueti
		draw_rect(Rect2(0, h * 0.59, w, h * 0.41), Color(0.08, 0.095, 0.11, 0.92))
		draw_line(Vector2(0, h * 0.59), Vector2(w, h * 0.59), Color(0.32, 0.36, 0.40, 0.65), 2.0)
		# Sur kule siluetleri
		var tower_xs: Array[float] = [0.14, 0.48, 0.78, 0.92]
		for tx: float in tower_xs:
			var px: float = w * tx
			draw_rect(Rect2(px - 22, h * 0.52, 44, h * 0.12), Color(0.07, 0.085, 0.10, 0.95))
			draw_rect(Rect2(px - 26, h * 0.505, 52, 12), Color(0.16, 0.11, 0.09, 0.95))
		# Çapraz ODM çelik kablo çizgileri
		draw_line(Vector2(w * 0.08, h * 0.0), Vector2(w * 0.95, h * 0.72), Color(0.75, 0.85, 0.90, 0.08), 1.5)
		draw_line(Vector2(w * 0.98, h * 0.14), Vector2(w * 0.25, h * 0.85), Color(0.30, 0.78, 0.58, 0.10), 1.5)


class _ScoutCrest extends Control:
	func _draw() -> void:
		var cx := size.x * 0.5
		var w := size.x
		var h := size.y
		# Kalkan formu
		var shield := PackedVector2Array([
			Vector2(cx - w * 0.44, 4),
			Vector2(cx + w * 0.44, 4),
			Vector2(cx + w * 0.42, h * 0.58),
			Vector2(cx, h - 3),
			Vector2(cx - w * 0.42, h * 0.58),
		])
		draw_colored_polygon(shield, Color(0.12, 0.34, 0.25, 1.0))
		draw_polyline(shield + PackedVector2Array([shield[0]]), Color(0.78, 0.86, 0.84, 0.9), 2.0)
		# Özgürlük Kanatları soyut çift kanat çizimi (sol beyaz, sağ koyu lacivert/çelik)
		var left_wing := PackedVector2Array([
			Vector2(cx - 2, h * 0.20),
			Vector2(cx - w * 0.34, h * 0.28),
			Vector2(cx - w * 0.24, h * 0.58),
			Vector2(cx - 2, h * 0.72),
		])
		var right_wing := PackedVector2Array([
			Vector2(cx + 2, h * 0.18),
			Vector2(cx + w * 0.34, h * 0.26),
			Vector2(cx + w * 0.24, h * 0.56),
			Vector2(cx + 2, h * 0.70),
		])
		draw_colored_polygon(left_wing, Color(0.92, 0.94, 0.96, 0.95))
		draw_colored_polygon(right_wing, Color(0.14, 0.26, 0.46, 0.95))
