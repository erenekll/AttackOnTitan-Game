extends "res://scripts/titan_base_shifter.gd"
## Armored Titan (Zırhlı Titan — 15m Tank / Yıkıcı) kontrolcüsü.
## - Kırılabilir zırh plakaları (chest, arms, legs, nape): %75 -> kırılınca %0 (tam hasar)
## - Sol Tık: 2 aşamalı Ağır Zırh Yumruğu / Omuz Darbesi
## - E / Shift: Koçbaşı Hücumu (sıcak buhar jeti + yüksek FOV + toprak sıçraması)
## - Q: Zırh Dökme (Armor Shed — hız +%45, savunma %75 -> %25 faz 2 modu)

@export var charge_cooldown_sec: float = 6.0
@export var shed_cooldown_sec: float = 12.0

var charge_cd: float = 0.0
var shed_cd: float = 0.0
var armor_shed_active: bool = false
var _combo_step: int = 0
var _plate_shards: Array[MeshInstance3D] = []


func _on_shifter_ready() -> void:
	shifter_id = "armored"
	display_name = "Zırhlı Titan"
	titan_height_m = 15.0
	max_hp = 2600.0
	hp = max_hp
	base_defense_pct = 75.0
	walk_speed = 12.0
	sprint_speed = 29.0
	max_stamina = 95.0
	stamina = max_stamina
	nape_trait = "Zırh plakaları kırılmadan düşük hasar alır"

	register_armor_zone("chest", 100.0)
	register_armor_zone("arms", 100.0)
	register_armor_zone("legs", 100.0)
	register_armor_zone("nape", 100.0)

	safe_load_audio("step", "res://audio/armor_step.wav")
	safe_load_audio("charge", "res://audio/armor_charge_roar.wav")
	safe_load_audio("crack", "res://audio/armor_crack.wav")

	_body_mat = TITAN_MATERIALS.build_armored_plate_material()
	var shard_mesh := BoxMesh.new()
	shard_mesh.size = Vector3(1.1, 0.45, 0.85)
	_plate_shards = create_pooled_mesh(shard_mesh, _body_mat, 14)


func trigger_heavy_punch() -> void:
	_combo_step = 2 if _combo_step == 1 else 1
	start_skill("ARMOR_PUNCH_%d" % _combo_step, 0.64, 7.0)
	play_sfx("step")
	_trauma = 0.62 if _combo_step == 2 else 0.42
	_fov_kick = 6.2
	feedback_message.emit("Ağır Zırh Yumruğu (%d/2)!" % _combo_step, true)


func trigger_armored_charge() -> void:
	if charge_cd > 0.0:
		return
	charge_cd = charge_cooldown_sec
	start_skill("ARMORED_CHARGE", 1.35, 16.0)
	play_sfx("charge")
	_trauma = 0.85
	_fov_kick = 13.5
	feedback_message.emit("Koçbaşı Hücumu! (E)", true)


func trigger_armor_shed() -> void:
	if shed_cd > 0.0 or armor_shed_active:
		return
	shed_cd = shed_cooldown_sec
	armor_shed_active = true
	base_defense_pct = 25.0
	walk_speed *= 1.45
	sprint_speed *= 1.45
	armor_zones["arms"] = 0.0
	armor_zones["legs"] = 0.0
	start_skill("ARMOR_SHED", 0.9, 10.0)
	play_sfx("crack")
	_trauma = 1.0
	for i in range(_plate_shards.size()):
		var sh := _plate_shards[i]
		var ang := (float(i) / float(_plate_shards.size())) * TAU
		var dir := Vector3(cos(ang), randf_range(0.35, 0.85), sin(ang)).normalized()
		sh.global_position = global_position + Vector3(0.0, randf_range(3.0, 10.0), 0.0)
		sh.visible = true
		sh.set_meta("life", 2.0)
		sh.set_meta("vel", dir * randf_range(16.0, 28.0))
	feedback_message.emit("Zırh Döküldü — Faz 2: Hız +%45, Savunma %25! (Q)", true)


func _physics_process(delta: float) -> void:
	charge_cd = maxf(0.0, charge_cd - delta)
	shed_cd = maxf(0.0, shed_cd - delta)
	_apply_heat_shader_params(delta)

	if _skill_timer > 0.0:
		_skill_timer = maxf(0.0, _skill_timer - delta)
		skill_progress = 1.0 - (_skill_timer / maxf(0.01, _skill_duration))
		if active_skill == "ARMORED_CHARGE":
			var fwd := -global_transform.basis.z.normalized()
			velocity.x = fwd.x * 38.0 * (1.45 if armor_shed_active else 1.0)
			velocity.z = fwd.z * 38.0 * (1.45 if armor_shed_active else 1.0)
		if _skill_timer <= 0.0:
			active_skill = "IDLE"
			skill_progress = 0.0

	for sh in _plate_shards:
		var life := float(sh.get_meta("life", 0.0))
		if life > 0.0:
			life = maxf(0.0, life - delta)
			sh.set_meta("life", life)
			var vel := sh.get_meta("vel", Vector3.ZERO) as Vector3
			vel.y -= 24.0 * delta
			sh.set_meta("vel", vel)
			sh.global_position += vel * delta
			sh.rotate_z(delta * 6.0)
			if life <= 0.0 or sh.global_position.y < 0.0:
				sh.visible = false
				sh.set_meta("life", 0.0)

	if is_controlled and active_skill != "ARMORED_CHARGE":
		var inp := Input.get_vector("move_left", "move_right", "move_forward", "move_back")
		var fwd := -global_transform.basis.z
		fwd.y = 0.0
		var right := global_transform.basis.x
		right.y = 0.0
		var move_dir := (right.normalized() * inp.x - fwd.normalized() * inp.y).normalized()
		_step_camera_and_motion(delta, Input.is_action_pressed("boost"), move_dir)
	elif is_controlled:
		move_and_slide()
