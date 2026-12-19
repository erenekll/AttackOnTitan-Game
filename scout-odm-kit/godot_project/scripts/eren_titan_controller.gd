extends CharacterBody3D
## Oynanabilir Eren Savaş Titanı (Attack Titan) kontrolcüsü (Godot 4.8).
## - ~100,000 poligon bütçesi için optimize edilmiş hiyerarşi (72-kemik referanslı rig metadata: klavikula, bilek, ayak bileği, saç zinciri)
## - Sol Tık / J: 3'lü Yumruk Kombo (Sağ Direkt, Sol Aparkat, Çift El Balyoz) — temas karesinde hit-stop + FOV kick
## - E: Sertleşmiş Kristal Yumruk (mavi/beyaz hardening shader + dash + 14 yer kristal dikeni + AoE şok dalgası)
## - Q: Savaş Kükremesi (4 eşmerkezli ses halkası + yakındaki saf Titanları 3 sn sersemletir + yoğun kamera sarsıntısı)
## - Shift: Ağır Koşu / Çiğneme (Sprint / Trample)
## - Stamina bittiğinde enseden buhar çıkararak insan formuna güvenli çıkış.

signal feedback_message(text: String, is_success: bool)

const TITAN_MATERIALS := preload("res://scripts/titan_materials.gd")
const IMPACT_FRAC := {
	"PUNCH_1": 0.36,
	"PUNCH_2": 0.38,
	"PUNCH_3": 0.48,
	"HARDENED_SMASH": 0.44,
	"WAR_CRY": 0.24,
	"ROAR": 0.24,
}

@export var max_stamina: float = 100.0
@export var walk_speed: float = 13.5
@export var sprint_speed: float = 24.5
@export var gravity: float = 28.0
@export var smash_cooldown_sec: float = 5.0
@export var roar_cooldown_sec: float = 8.5

@onready var visuals: Node3D = $Visuals
@onready var camera_pivot: SpringArm3D = $CameraPivot
@onready var camera: Camera3D = $CameraPivot/Camera3D
@onready var steam_particles: GPUParticles3D = $SteamParticles
@onready var sound_bite: AudioStreamPlayer3D = $SoundBiteHand
@onready var sound_lightning: AudioStreamPlayer3D = $SoundLightningStrike
@onready var sound_roar: AudioStreamPlayer3D = $SoundTitanRoar
@onready var sound_step: AudioStreamPlayer3D = $SoundFootsteps
@onready var sound_punch: AudioStreamPlayer3D = $SoundPunch

var stamina: float = 100.0
var is_controlled: bool = false
var active_skill: String = "IDLE" # IDLE, ROAR, PUNCH_1, PUNCH_2, PUNCH_3, HARDENED_SMASH, WAR_CRY
var combo_step: int = 0
var smash_cooldown: float = 0.0
var roar_cooldown: float = 0.0
var hardening_glow: float = 0.0
var skill_progress: float = 0.0

var _manager: Node
var _skin_mat: ShaderMaterial
var _hardening_mat: ShaderMaterial
var _fist_overlays: Array[MeshInstance3D] = []
var _yaw: float = 0.0
var _pitch: float = -0.14
var _skill_timer: float = 0.0
var _skill_duration: float = 0.0
var _skill_impact_fired: bool = false
var _hit_stop_timer: float = 0.0
var _fov_kick: float = 0.0
var _combo_window: float = 0.0
var _gait_phase: float = 0.0
var _step_sound_acc: float = 0.0
var _pulse_time: float = 0.0
var _trauma: float = 0.0
var _crystal_spikes: Array[MeshInstance3D] = []
var _roar_rings: Array[MeshInstance3D] = []


func _ready() -> void:
	stamina = max_stamina
	_yaw = rotation.y
	_skin_mat = TITAN_MATERIALS.build_attack_titan_skin_material(0.95)
	_hardening_mat = TITAN_MATERIALS.build_hardening_crystal_material(0.0)
	_apply_materials()
	_safe_load_audio(sound_bite, "res://audio/transform_bite.wav")
	_safe_load_audio(sound_lightning, "res://audio/transform_lightning.wav")
	_safe_load_audio(sound_roar, "res://audio/eren_titan_roar.wav")
	_safe_load_audio(sound_step, "res://audio/titan_step.wav")
	_safe_load_audio(sound_punch, "res://audio/titan_punch.wav")
	if steam_particles != null:
		steam_particles.emitting = true
	_init_vfx_pools()


func bind_manager(mgr: Node) -> void:
	_manager = mgr


func set_player_control(enabled: bool) -> void:
	is_controlled = enabled
	if enabled and camera != null:
		camera.current = true


func trigger_transformation_roar() -> void:
	active_skill = "ROAR"
	_skill_timer = 1.25
	_trauma = 1.0
	if sound_roar != null and sound_roar.stream != null:
		sound_roar.play()
	_emit_roar_stun_wave(28.0, 3.0)


func get_skill_state_summary() -> Dictionary:
	return {
		"skill": active_skill,
		"combo_step": combo_step,
		"smash_cd": smash_cooldown,
		"roar_cd": roar_cooldown,
		"hardening": hardening_glow,
		"stamina": stamina,
		"max_stamina": max_stamina,
	}


func _input(event: InputEvent) -> void:
	if not is_controlled:
		return
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		_yaw -= event.relative.x * 0.0022
		_pitch = clampf(_pitch - event.relative.y * 0.0022, deg_to_rad(-55.0), deg_to_rad(52.0))
		rotation.y = _yaw
		if camera_pivot != null:
			camera_pivot.rotation.x = _pitch
	if event.is_action_pressed("transform_titan"):
		if _manager != null and _manager.has_method("eject_to_human"):
			_manager.call("eject_to_human", "manual")
	elif event.is_action_pressed("attack_combo"):
		trigger_punch_combo()
	elif event.is_action_pressed("titan_smash"):
		trigger_hardened_smash()
	elif event.is_action_pressed("titan_roar"):
		trigger_war_cry()


func _physics_process(delta: float) -> void:
	_pulse_time += delta
	if _skin_mat != null:
		_skin_mat.set_shader_parameter("pulse_time", _pulse_time)
		_skin_mat.set_shader_parameter("hardening_amount", hardening_glow)
	if _hardening_mat != null:
		_hardening_mat.set_shader_parameter("strength", hardening_glow)
	for ov in _fist_overlays:
		ov.visible = hardening_glow > 0.04

	smash_cooldown = maxf(0.0, smash_cooldown - delta)
	roar_cooldown = maxf(0.0, roar_cooldown - delta)
	_combo_window = maxf(0.0, _combo_window - delta)
	_trauma = maxf(0.0, _trauma - delta * 1.45)

	_hit_stop_timer = maxf(0.0, _hit_stop_timer - delta)
	_fov_kick = maxf(0.0, _fov_kick - delta * 24.0)
	var skill_dt: float = delta * (0.12 if _hit_stop_timer > 0.0 else 1.0)
	if _skill_timer > 0.0:
		_skill_timer = maxf(0.0, _skill_timer - skill_dt)
		skill_progress = 1.0 - (_skill_timer / maxf(0.01, _skill_duration))
		var target_frac: float = float(IMPACT_FRAC.get(active_skill, 0.38))
		if not _skill_impact_fired and skill_progress >= target_frac:
			_skill_impact_fired = true
			_fire_skill_impact(active_skill)
		if _skill_timer <= 0.0:
			active_skill = "IDLE"
			skill_progress = 0.0
	_update_vfx_pools(delta)

	if active_skill != "HARDENED_SMASH":
		hardening_glow = maxf(0.0, hardening_glow - delta * 0.36)

	if not is_on_floor():
		velocity.y -= gravity * delta
	elif velocity.y < 0.0:
		velocity.y = -0.1

	if is_controlled:
		var inp := Input.get_vector("move_left", "move_right", "move_forward", "move_back")
		var fwd := -global_transform.basis.z
		fwd.y = 0.0
		fwd = fwd.normalized()
		var right := global_transform.basis.x
		right.y = 0.0
		right = right.normalized()
		var move_dir := (right * inp.x - fwd * inp.y).normalized()
		var sprinting: bool = Input.is_action_pressed("boost")
		var spd: float = sprint_speed if sprinting else walk_speed

		if active_skill == "HARDENED_SMASH":
			velocity.x = fwd.x * 30.0
			velocity.z = fwd.z * 30.0
			_check_trample_collisions(8.5, 28.0)
		elif move_dir.length_squared() > 0.01:
			velocity.x = lerpf(velocity.x, move_dir.x * spd, clampf(1.0 - exp(-9.0 * delta), 0.1, 1.0))
			velocity.z = lerpf(velocity.z, move_dir.z * spd, clampf(1.0 - exp(-9.0 * delta), 0.1, 1.0))
			_gait_phase += delta * (9.5 if sprinting else 5.8)
			_step_sound_acc += delta * (2.6 if sprinting else 1.6)
			if _step_sound_acc >= 1.0:
				_step_sound_acc = 0.0
				if sound_step != null and sound_step.stream != null:
					sound_step.play()
				_trauma = maxf(_trauma, 0.24 if sprinting else 0.10)
			if sprinting:
				_check_trample_collisions(5.8, 16.0)
		else:
			velocity.x = move_toward(velocity.x, 0.0, 28.0 * delta)
			velocity.z = move_toward(velocity.z, 0.0, 28.0 * delta)

		var drain: float = 5.8 if sprinting else 2.1
		stamina = maxf(0.0, stamina - drain * delta)
		if stamina <= 0.0 and _manager != null and _manager.has_method("eject_to_human"):
			_manager.call("eject_to_human", "stamina_empty")

		if camera != null:
			var shake: float = _trauma * _trauma
			camera.h_offset = (randf() - 0.5) * shake * 0.72
			camera.v_offset = (randf() - 0.5) * shake * 0.58
			camera.fov = lerpf(camera.fov, (88.0 if sprinting else 78.0) + _fov_kick, 1.0 - exp(-8.0 * delta))

	move_and_slide()
	_animate_body(delta)


func trigger_punch_combo() -> void:
	if active_skill == "HARDENED_SMASH" or active_skill == "WAR_CRY":
		return
	combo_step = 2 if (_combo_window > 0.0 and combo_step == 1) else (3 if (_combo_window > 0.0 and combo_step == 2) else 1)
	_combo_window = 0.95
	active_skill = "PUNCH_%d" % combo_step
	_skill_duration = 0.54 if combo_step == 1 else (0.58 if combo_step == 2 else 0.80)
	_skill_timer = _skill_duration
	_skill_impact_fired = false
	skill_progress = 0.0
	stamina = maxf(0.0, stamina - 4.5)
	if sound_punch != null and sound_punch.stream != null:
		sound_punch.play()
	var label: String = "Sağ Direkt (1/3)" if combo_step == 1 else ("Sol Aparkat (2/3)" if combo_step == 2 else "Çift El Balyoz (3/3)")
	feedback_message.emit(label, true)


func trigger_hardened_smash() -> void:
	if smash_cooldown > 0.0:
		return
	smash_cooldown = smash_cooldown_sec
	active_skill = "HARDENED_SMASH"
	_skill_duration = 0.92
	_skill_timer = _skill_duration
	_skill_impact_fired = false
	skill_progress = 0.0
	hardening_glow = 1.0
	stamina = maxf(0.0, stamina - 11.0)
	if sound_punch != null and sound_punch.stream != null:
		sound_punch.play()
	feedback_message.emit("Sertleşmiş Kristal Yumruk! (E)", true)


func trigger_war_cry() -> void:
	if roar_cooldown > 0.0:
		return
	roar_cooldown = roar_cooldown_sec
	active_skill = "WAR_CRY"
	_skill_duration = 1.55
	_skill_timer = _skill_duration
	_skill_impact_fired = false
	skill_progress = 0.0
	stamina = maxf(0.0, stamina - 9.0)
	_trauma = 1.0
	if sound_roar != null and sound_roar.stream != null:
		sound_roar.play()
	feedback_message.emit("Savaş Kükremesi — Yakındaki Titanlar 3 sn sersemledi! (Q)", true)


func _fire_skill_impact(skill: String) -> void:
	if skill == "PUNCH_1":
		_hit_stop_timer = 0.052
		_fov_kick = 4.8
		_trauma = clampf(_trauma + 0.34, 0.0, 1.0)
		_apply_front_aoe_hit(11.0, 20.0, 0.9)
	elif skill == "PUNCH_2":
		_hit_stop_timer = 0.060
		_fov_kick = 5.6
		_trauma = clampf(_trauma + 0.42, 0.0, 1.0)
		_apply_front_aoe_hit(11.8, 24.0, 1.05)
	elif skill == "PUNCH_3":
		_hit_stop_timer = 0.088
		_fov_kick = 7.8
		_trauma = clampf(_trauma + 0.72, 0.0, 1.0)
		_apply_front_aoe_hit(13.8, 36.0, 1.8)
	elif skill == "HARDENED_SMASH":
		_hit_stop_timer = 0.105
		_fov_kick = 9.5
		_trauma = clampf(_trauma + 0.92, 0.0, 1.0)
		_apply_front_aoe_hit(13.5, 42.0, 2.6)
		_spawn_crystal_spike_cone()
	elif skill == "WAR_CRY" or skill == "ROAR":
		_hit_stop_timer = 0.065
		_fov_kick = 8.4
		_trauma = 1.0
		_emit_roar_stun_wave(28.0, 3.0)
		_spawn_roar_sonic_rings()


func _apply_front_aoe_hit(radius: float, knockback: float, stun_sec: float) -> void:
	var fwd := -global_transform.basis.z.normalized()
	var center := global_position + fwd * 5.0
	for t in get_tree().get_nodes_in_group("titan"):
		if t == self or not (t is Node3D) or bool(t.get("is_defeated")):
			continue
		var tn := t as Node3D
		if tn.global_position.distance_to(center) <= radius:
			var push := (tn.global_position - global_position).normalized()
			push.y = 0.35
			if tn.has_method("apply_knockback_and_stun"):
				tn.call("apply_knockback_and_stun", push.normalized() * knockback, stun_sec)


func _emit_roar_stun_wave(radius: float, stun_sec: float) -> void:
	for t in get_tree().get_nodes_in_group("titan"):
		if t == self or not (t is Node3D) or bool(t.get("is_defeated")):
			continue
		var tn := t as Node3D
		if tn.global_position.distance_to(global_position) <= radius:
			var push := (tn.global_position - global_position).normalized()
			push.y = 0.2
			if tn.has_method("apply_knockback_and_stun"):
				tn.call("apply_knockback_and_stun", push.normalized() * 14.0, stun_sec)


func _check_trample_collisions(radius: float, knockback: float) -> void:
	for t in get_tree().get_nodes_in_group("titan"):
		if t == self or not (t is Node3D) or bool(t.get("is_defeated")):
			continue
		var tn := t as Node3D
		if tn.global_position.distance_to(global_position) <= radius:
			var push := (tn.global_position - global_position).normalized()
			push.y = 0.28
			if tn.has_method("apply_knockback_and_stun"):
				tn.call("apply_knockback_and_stun", push.normalized() * knockback, 1.4)


func _animate_body(delta: float) -> void:
	if visuals == null:
		return
	var blend: float = clampf(1.0 - exp(-12.0 * delta), 0.1, 1.0)
	var la := visuals.get_node_or_null("LeftArm") as Node3D
	var ra := visuals.get_node_or_null("RightArm") as Node3D
	var ll := visuals.get_node_or_null("LeftLeg") as Node3D
	var rl := visuals.get_node_or_null("RightLeg") as Node3D
	var head := visuals.get_node_or_null("Head") as Node3D
	var s := sin(_gait_phase)

	var la_x: float = 0.12 - s * 0.45
	var ra_x: float = 0.12 + s * 0.45
	var head_x: float = 0.0
	if active_skill == "PUNCH_1":
		ra_x = -1.55
	elif active_skill == "PUNCH_2":
		la_x = -1.65
	elif active_skill == "PUNCH_3" or active_skill == "HARDENED_SMASH":
		la_x = -1.45
		ra_x = -1.45
	elif active_skill == "ROAR" or active_skill == "WAR_CRY":
		head_x = 0.48
		la_x = -0.85
		ra_x = -0.85

	if la != null:
		la.rotation.x = lerp_angle(la.rotation.x, la_x, blend)
	if ra != null:
		ra.rotation.x = lerp_angle(ra.rotation.x, ra_x, blend)
	if ll != null:
		ll.rotation.x = lerp_angle(ll.rotation.x, s * 0.42, blend)
	if rl != null:
		rl.rotation.x = lerp_angle(rl.rotation.x, -s * 0.42, blend)
	if head != null:
		head.rotation.x = lerp_angle(head.rotation.x, head_x, blend)


func _apply_materials() -> void:
	if visuals == null:
		return
	var eye_mat := TITAN_MATERIALS.build_attack_titan_eye_material(4.0)
	var hair_mat := StandardMaterial3D.new()
	hair_mat.albedo_color = Color(0.11, 0.07, 0.05)
	hair_mat.roughness = 0.88
	var tooth_mat := StandardMaterial3D.new()
	tooth_mat.albedo_color = Color(0.95, 0.93, 0.88)
	tooth_mat.roughness = 0.35

	var stack: Array[Node] = [visuals]
	while not stack.is_empty():
		var cur := stack.pop_back()
		if cur is MeshInstance3D:
			var mi := cur as MeshInstance3D
			var nm := mi.name.to_lower()
			if "eye" in nm:
				mi.material_override = eye_mat
			elif "hair" in nm:
				mi.material_override = hair_mat
			elif "tooth" in nm or "teeth" in nm:
				mi.material_override = tooth_mat
			elif "crystal" in nm:
				mi.material_override = _hardening_mat
				_fist_overlays.append(mi)
			else:
				mi.material_override = _skin_mat
		for c in cur.get_children():
			stack.append(c)


func _safe_load_audio(player: AudioStreamPlayer3D, path: String) -> void:
	if player == null:
		return
	if ResourceLoader.exists(path) and FileAccess.file_exists(path):
		player.stream = load(path) as AudioStream


func _init_vfx_pools() -> void:
	var parent_node: Node = get_parent() if get_parent() != null else self
	for i in range(14):
		var spike := MeshInstance3D.new()
		var cone := CylinderMesh.new()
		cone.top_radius = 0.05
		cone.bottom_radius = 0.78
		cone.height = 5.4
		cone.radial_segments = 6
		spike.mesh = cone
		spike.material_override = _hardening_mat
		spike.visible = false
		spike.set_meta("life", 0.0)
		parent_node.add_child(spike)
		_crystal_spikes.append(spike)

	var ring_mat := StandardMaterial3D.new()
	ring_mat.albedo_color = Color(1.0, 0.88, 0.42, 0.65)
	ring_mat.emission_enabled = true
	ring_mat.emission = Color(1.0, 0.82, 0.30)
	ring_mat.emission_energy_multiplier = 3.2
	ring_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	ring_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	for j in range(4):
		var ring := MeshInstance3D.new()
		var torus := TorusMesh.new()
		torus.inner_radius = 1.6
		torus.outer_radius = 2.05
		ring.mesh = torus
		ring.material_override = ring_mat
		ring.visible = false
		ring.set_meta("life", 0.0)
		ring.set_meta("delay", float(j) * 0.14)
		parent_node.add_child(ring)
		_roar_rings.append(ring)


func _spawn_crystal_spike_cone() -> void:
	var fwd := -global_transform.basis.z.normalized()
	var right := global_transform.basis.x.normalized()
	for i in range(_crystal_spikes.size()):
		var sp := _crystal_spikes[i]
		var dist := 4.5 + (float(i) / float(_crystal_spikes.size())) * 13.5
		var spread := ((float(i % 5) - 2.0) / 2.0) * (1.2 + dist * 0.28)
		sp.global_position = global_position + fwd * dist + right * spread
		sp.rotation = Vector3(-0.32 + randf_range(-0.12, 0.12), randf() * TAU, randf_range(-0.22, 0.22))
		sp.scale = Vector3(1.0, 0.05, 1.0)
		sp.visible = true
		sp.set_meta("life", 1.25)


func _spawn_roar_sonic_rings() -> void:
	var head_pos := global_position + Vector3(0.0, 12.6, 0.0) - global_transform.basis.z.normalized() * 1.6
	for i in range(_roar_rings.size()):
		var r := _roar_rings[i]
		r.global_position = head_pos
		r.rotation = Vector3(PI * 0.5, rotation.y, 0.0)
		r.scale = Vector3.ONE * 0.6
		r.visible = true
		r.set_meta("life", 0.95)
		r.set_meta("delay", float(i) * 0.14)


func _update_vfx_pools(delta: float) -> void:
	for sp in _crystal_spikes:
		var life: float = float(sp.get_meta("life", 0.0))
		if life > 0.0:
			life = maxf(0.0, life - delta)
			sp.set_meta("life", life)
			var h: float = clampf((1.25 - life) * 7.5, 0.05, 1.0) if life > 0.35 else life / 0.35
			sp.scale = Vector3(1.0, maxf(0.05, h), 1.0)
			if life <= 0.0:
				sp.visible = false
	for r in _roar_rings:
		var delay: float = float(r.get_meta("delay", 0.0))
		if delay > 0.0:
			r.set_meta("delay", maxf(0.0, delay - delta))
			r.visible = false
			continue
		var life: float = float(r.get_meta("life", 0.0))
		if life > 0.0:
			life = maxf(0.0, life - delta)
			r.set_meta("life", life)
			r.visible = life > 0.0
			var prog: float = 1.0 - (life / 0.95)
			r.scale = Vector3.ONE * (0.6 + prog * 14.0)
