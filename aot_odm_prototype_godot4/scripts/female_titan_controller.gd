extends "res://scripts/titan_base_shifter.gd"
## Female Titan (Dişi Titan — 14m Suikastçı / Çevik) kontrolcüsü.
## - Sol Tık: 4 vuruşlu Dövüş Sanatları Kombo (Yüksek tekme, döner tekme, dirsek, yere çarpma)
## - E: Kristalize Ense / Uzuv Koruması (%95 savunma + bıçak sektirme kıvılcımları)
## - Q: Çekim Çığlığı (yakındaki saf titanları kendine doğru çeker)
## - Shift: Akrobatik Koşu & Yüksek Zıplama (leap_attack)

@export var crystal_cooldown_sec: float = 6.5
@export var scream_cooldown_sec: float = 9.5

var crystal_cd: float = 0.0
var scream_cd: float = 0.0
var crystal_zone: String = "none" # none, nape, hand, leg
var _crystal_timer: float = 0.0
var _martial_step: int = 0
var _crystal_mat: ShaderMaterial = null
var _scream_rings: Array[MeshInstance3D] = []


func _on_shifter_ready() -> void:
	shifter_id = "female"
	display_name = "Dişi Titan"
	titan_height_m = 14.0
	max_hp = 1900.0
	hp = max_hp
	base_defense_pct = 30.0
	walk_speed = 16.5
	sprint_speed = 31.0
	max_stamina = 135.0
	stamina = max_stamina
	nape_trait = "Ense kristallenebilir (Geçici dokunulmazlık)"

	safe_load_audio("scream", "res://audio/female_scream.wav")
	safe_load_audio("crystal", "res://audio/crystal_harden.wav")
	safe_load_audio("hit", "res://audio/martial_hit.wav")

	_body_mat = TITAN_MATERIALS.build_female_muscle_material()
	_crystal_mat = TITAN_MATERIALS.build_hardening_crystal_material(0.0)

	var ring_mesh := TorusMesh.new()
	ring_mesh.inner_radius = 1.4
	ring_mesh.outer_radius = 1.72
	var ring_mat := StandardMaterial3D.new()
	ring_mat.albedo_color = Color(0.58, 0.88, 1.0, 0.65)
	ring_mat.emission_enabled = true
	ring_mat.emission = Color(0.32, 0.80, 1.0)
	ring_mat.emission_energy_multiplier = 2.6
	ring_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	ring_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_scream_rings = create_pooled_mesh(ring_mesh, ring_mat, 3)


func trigger_martial_combo() -> void:
	_martial_step = (_martial_step % 4) + 1
	var names := ["Yüksek Tekme", "Döner Tekme", "Dirsek Darbesi", "Yere Çarpma"]
	start_skill("MARTIAL_%d" % _martial_step, 0.42 if _martial_step < 4 else 0.64, 5.0)
	play_sfx("hit")
	_fov_kick = 5.5
	_trauma = 0.38 if _martial_step < 4 else 0.72
	feedback_message.emit("%s (%d/4)" % [names[_martial_step - 1], _martial_step], true)


func trigger_crystallize(zone: String = "nape") -> void:
	if crystal_cd > 0.0:
		return
	crystal_cd = crystal_cooldown_sec
	crystal_zone = zone
	_crystal_timer = 4.2
	base_defense_pct = 95.0
	if _crystal_mat != null:
		_crystal_mat.set_shader_parameter("strength", 1.0)
	play_sfx("crystal")
	start_skill("CRYSTALLIZE", 0.55, 8.0)
	feedback_message.emit("Kristalize Koruma (%s) — %%95 Savunma! (E)" % zone.to_upper(), true)


func trigger_attraction_scream() -> void:
	if scream_cd > 0.0:
		return
	scream_cd = scream_cooldown_sec
	start_skill("ATTRACTION_SCREAM", 1.25, 11.0)
	play_sfx("scream")
	_trauma = 0.84
	for i in range(_scream_rings.size()):
		var r := _scream_rings[i]
		r.global_position = global_position + Vector3(0.0, 11.8, 0.0)
		r.scale = Vector3.ONE * 0.5
		r.visible = true
		r.set_meta("life", 0.95 + float(i) * 0.14)
	for t in get_tree().get_nodes_in_group("titan"):
		if t == self or t.is_in_group("shifter_titan") or not (t is Node3D):
			continue
		var tn := t as Node3D
		if tn.global_position.distance_to(global_position) <= 58.0:
			var to_me := (global_position - tn.global_position).normalized()
			tn.global_position += to_me * 2.5
	feedback_message.emit("Çekim Çığlığı — Saf Titanlar çekiliyor! (Q)", true)


func trigger_leap_attack() -> void:
	if not is_on_floor():
		return
	var fwd := -global_transform.basis.z.normalized()
	velocity = fwd * 28.0 + Vector3.UP * 18.0
	_fov_kick = 8.5
	start_skill("LEAP_ATTACK", 0.65, 9.0)


func _physics_process(delta: float) -> void:
	crystal_cd = maxf(0.0, crystal_cd - delta)
	scream_cd = maxf(0.0, scream_cd - delta)
	if _crystal_timer > 0.0:
		_crystal_timer = maxf(0.0, _crystal_timer - delta)
		if _crystal_timer <= 0.0:
			crystal_zone = "none"
			base_defense_pct = 30.0
			if _crystal_mat != null:
				_crystal_mat.set_shader_parameter("strength", 0.0)

	for r in _scream_rings:
		var rl := float(r.get_meta("life", 0.0))
		if rl > 0.0:
			rl = maxf(0.0, rl - delta)
			r.set_meta("life", rl)
			var prog := 1.0 - rl / 1.15
			r.scale = Vector3.ONE * (0.5 + prog * 18.0)
			if rl <= 0.0:
				r.visible = false

	_apply_heat_shader_params(delta)
	if _skill_timer > 0.0:
		_skill_timer = maxf(0.0, _skill_timer - delta)
		skill_progress = 1.0 - (_skill_timer / maxf(0.01, _skill_duration))
		if _skill_timer <= 0.0:
			active_skill = "IDLE"
			skill_progress = 0.0

	if is_controlled:
		var inp := Input.get_vector("move_left", "move_right", "move_forward", "move_back")
		var fwd := -global_transform.basis.z
		fwd.y = 0.0
		var right := global_transform.basis.x
		right.y = 0.0
		var move_dir := (right.normalized() * inp.x - fwd.normalized() * inp.y).normalized()
		_step_camera_and_motion(delta, Input.is_action_pressed("boost"), move_dir)
