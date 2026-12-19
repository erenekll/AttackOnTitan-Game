extends "res://scripts/titan_base_shifter.gd"
## Colossal Titan (Devasa Titan — 60m Felaket / Boss) kontrolcüsü.
## - Dönüşümde nükleer mantar bulutu + 100m şok dalgası
## - Sol Tık: Yıkıcı El Süpürmesi (Colossal Sweep)
## - E: Kavurucu Buhar Kalkanı (ODM halatlarını söker, DoT yakma verir, kendi kas/HP kütlesini eritir)
## - Q: Deprem Adımı (Seismic Stomp — geniş alan sismik dalga)

@export var steam_cooldown_sec: float = 8.0
@export var stomp_cooldown_sec: float = 10.0

var steam_cd: float = 0.0
var stomp_cd: float = 0.0
var steam_shield_active: bool = false
var _steam_shield_timer: float = 0.0
var _nuke_ring: MeshInstance3D = null
var _stomp_rings: Array[MeshInstance3D] = []


func _on_shifter_ready() -> void:
	shifter_id = "colossal"
	display_name = "Devasa Titan"
	titan_height_m = 60.0
	max_hp = 5000.0
	hp = max_hp
	base_defense_pct = 50.0
	walk_speed = 6.2
	sprint_speed = 9.0
	max_stamina = 75.0
	stamina = max_stamina
	heat_intensity = 1.6
	nape_trait = "Sadece aşırı yüksek ODM rotalarıyla ulaşılabilir"

	safe_load_audio("nuke", "res://audio/colossal_nuke.wav")
	safe_load_audio("steam", "res://audio/colossal_steam.wav")
	safe_load_audio("step", "res://audio/colossal_step.wav")

	_body_mat = TITAN_MATERIALS.build_colossal_muscle_material(1.6)
	var torus := TorusMesh.new()
	torus.inner_radius = 4.0
	torus.outer_radius = 5.4
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(1.0, 0.56, 0.22, 0.72)
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.42, 0.14)
	mat.emission_energy_multiplier = 3.5
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_stomp_rings = create_pooled_mesh(torus, mat, 3)
	_nuke_ring = _stomp_rings[0]


func trigger_nuclear_transformation() -> void:
	play_sfx("nuke")
	_trauma = 1.0
	_fov_kick = 18.0
	if _nuke_ring != null:
		_nuke_ring.global_position = global_position + Vector3(0.0, 2.0, 0.0)
		_nuke_ring.scale = Vector3.ONE * 1.2
		_nuke_ring.visible = true
		_nuke_ring.set_meta("life", 2.2)
	feedback_message.emit("NÜKLEER DÖNÜŞÜM! 100m Şok Dalgası!", true)


func trigger_colossal_sweep() -> void:
	start_skill("COLOSSAL_SWEEP", 1.15, 10.0)
	play_sfx("step")
	_trauma = 0.88
	_fov_kick = 7.5
	feedback_message.emit("Yıkıcı El Süpürmesi! (Sol Tık)", true)


func trigger_steam_shield() -> void:
	if steam_cd > 0.0:
		return
	steam_cd = steam_cooldown_sec
	steam_shield_active = true
	steam_emitting = true
	_steam_shield_timer = 4.2
	heat_intensity = 3.2
	play_sfx("steam")
	start_skill("STEAM_SHIELD", 4.2, 18.0)
	feedback_message.emit("Kavurucu Buhar Kalkanı — ODM halatları kopuyor! (E)", true)


func trigger_seismic_stomp() -> void:
	if stomp_cd > 0.0:
		return
	stomp_cd = stomp_cooldown_sec
	start_skill("SEISMIC_STOMP", 1.1, 14.0)
	play_sfx("step")
	_trauma = 1.0
	for i in range(1, _stomp_rings.size()):
		var r := _stomp_rings[i]
		r.global_position = global_position + Vector3(0.0, 0.8, 0.0)
		r.scale = Vector3.ONE * 1.0
		r.visible = true
		r.set_meta("life", 1.45 + float(i) * 0.25)
	feedback_message.emit("Deprem Adımı! (Q)", true)


func _physics_process(delta: float) -> void:
	steam_cd = maxf(0.0, steam_cd - delta)
	stomp_cd = maxf(0.0, stomp_cd - delta)

	if steam_shield_active:
		_steam_shield_timer = maxf(0.0, _steam_shield_timer - delta)
		# Buhar kullandıkça kas kütlesi ve maksimum HP kademeli olarak erir
		max_hp = maxf(1200.0, max_hp - 42.0 * delta)
		hp = maxf(1.0, minf(max_hp, hp - 115.0 * delta))
		shifter_hp_changed.emit(hp, max_hp)
		if _steam_shield_timer <= 0.0:
			steam_shield_active = false
			steam_emitting = false
			heat_intensity = 1.6

	for r in _stomp_rings:
		var rl := float(r.get_meta("life", 0.0))
		if rl > 0.0:
			rl = maxf(0.0, rl - delta)
			r.set_meta("life", rl)
			var prog := 1.0 - rl / 1.8
			r.scale = Vector3.ONE * (1.0 + prog * 28.0)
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
