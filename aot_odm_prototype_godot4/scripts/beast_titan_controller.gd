extends "res://scripts/titan_base_shifter.gd"
## Beast Titan (Canavar Titan — 17m Menzilli / Kontrol) kontrolcüsü.
## - Sol Tık: Geniş Süpürme (Wide Claw Sweep)
## - E: Kaya Yağmuru / Saçma Atışı (Boulder Barrage - 14 şarapnel havuzlu + Mach halkaları)
## - Q: Komuta Kükremesi (Command Scream - saf titanları hedefe yönlendirir)
## - R: Hassas Tekli Atış (Pitcher Snipe)

@export var barrage_cooldown_sec: float = 4.5
@export var scream_cooldown_sec: float = 9.0
@export var snipe_cooldown_sec: float = 5.5

var barrage_cd: float = 0.0
var scream_cd: float = 0.0
var snipe_cd: float = 0.0

var _shrapnel_pool: Array[MeshInstance3D] = []
var _mach_rings: Array[MeshInstance3D] = []
var _scream_ring: MeshInstance3D = null


func _on_shifter_ready() -> void:
	shifter_id = "beast"
	display_name = "Canavar Titan"
	titan_height_m = 17.0
	max_hp = 1800.0
	hp = max_hp
	base_defense_pct = 15.0
	walk_speed = 11.2
	sprint_speed = 18.8
	max_stamina = 120.0
	stamina = max_stamina
	nape_trait = "Uzun kollar arkayı kısmen korur"

	safe_load_audio("roar", "res://audio/beast_roar.wav")
	safe_load_audio("crush", "res://audio/rock_crush.wav")
	safe_load_audio("throw", "res://audio/rock_throw_sonic.wav")

	_body_mat = TITAN_MATERIALS.build_beast_fur_material()
	var rock_mesh := SphereMesh.new()
	rock_mesh.radius = 0.55
	rock_mesh.height = 1.1
	rock_mesh.radial_segments = 6
	rock_mesh.rings = 4
	var rock_mat := StandardMaterial3D.new()
	rock_mat.albedo_color = Color(0.42, 0.37, 0.31)
	rock_mat.roughness = 0.92
	_shrapnel_pool = create_pooled_mesh(rock_mesh, rock_mat, 16)

	var ring_mesh := TorusMesh.new()
	ring_mesh.inner_radius = 1.1
	ring_mesh.outer_radius = 1.45
	var ring_mat := StandardMaterial3D.new()
	ring_mat.albedo_color = Color(0.95, 0.78, 0.42, 0.65)
	ring_mat.emission_enabled = true
	ring_mat.emission = Color(0.95, 0.55, 0.18)
	ring_mat.emission_energy_multiplier = 2.4
	ring_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	ring_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_mach_rings = create_pooled_mesh(ring_mesh, ring_mat, 4)
	_scream_ring = _mach_rings[0]


func trigger_claw_sweep() -> void:
	if active_skill != "IDLE":
		return
	start_skill("CLAW_SWEEP", 0.62, 6.0)
	_fov_kick = 4.2
	_trauma = 0.35
	feedback_message.emit("Geniş Süpürme! (Sol Tık)", true)
	for t in get_tree().get_nodes_in_group("titan"):
		if t == self or not (t is Node3D):
			continue
		var tn := t as Node3D
		if tn.global_position.distance_to(global_position) <= 15.5 and tn.has_method("apply_knockback_and_stun"):
			tn.call("apply_knockback_and_stun", Vector3.ZERO, 1.35)


func trigger_boulder_barrage() -> void:
	if barrage_cd > 0.0:
		return
	barrage_cd = barrage_cooldown_sec
	start_skill("BOULDER_BARRAGE", 0.85, 14.0)
	play_sfx("crush")
	play_sfx("throw")
	_trauma = 0.78
	_fov_kick = 7.2
	var fwd := -global_transform.basis.z.normalized()
	var origin := global_position + Vector3(0.0, 11.2, 0.0) + fwd * 3.5
	for i in range(mini(14, _shrapnel_pool.size())):
		var rock := _shrapnel_pool[i]
		var t_spread := (float(i) / 13.0) * 2.0 - 1.0
		var pitch := ((float(i % 3) - 1.0) * 0.14) + randf_range(-0.04, 0.04)
		var dir := fwd.rotated(Vector3.UP, t_spread * 0.28).rotated(global_transform.basis.x, pitch).normalized()
		rock.global_position = origin
		rock.scale = Vector3.ONE * randf_range(0.75, 1.35)
		rock.visible = true
		rock.set_meta("life", 2.2)
		rock.set_meta("vel", dir * randf_range(78.0, 102.0))
	feedback_message.emit("Kaya Yağmuru / Saçma Atışı! (E)", true)


func trigger_command_scream() -> void:
	if scream_cd > 0.0:
		return
	scream_cd = scream_cooldown_sec
	start_skill("COMMAND_SCREAM", 1.35, 12.0)
	play_sfx("roar")
	_trauma = 0.92
	_fov_kick = 8.0
	if _scream_ring != null:
		_scream_ring.global_position = global_position + Vector3(0.0, 14.2, 0.0)
		_scream_ring.scale = Vector3.ONE * 0.8
		_scream_ring.visible = true
		_scream_ring.set_meta("life", 1.1)
	for t in get_tree().get_nodes_in_group("titan"):
		if t == self or t.is_in_group("shifter_titan") or not (t is Node3D):
			continue
		if (t as Node3D).global_position.distance_to(global_position) <= 65.0 and t.has_method("apply_knockback_and_stun"):
			t.call("apply_knockback_and_stun", Vector3.ZERO, 2.2)
	feedback_message.emit("Komuta Kükremesi — Saf Titanlar uyandırıldı! (Q)", true)


func trigger_pitcher_snipe() -> void:
	if snipe_cd > 0.0:
		return
	snipe_cd = snipe_cooldown_sec
	start_skill("PITCHER_SNIPE", 0.68, 10.0)
	play_sfx("throw")
	_trauma = 0.56
	_fov_kick = 6.5
	if not _shrapnel_pool.is_empty():
		var fwd := -global_transform.basis.z.normalized()
		var boulder := _shrapnel_pool[_shrapnel_pool.size() - 1]
		boulder.global_position = global_position + Vector3(0.0, 12.5, 0.0) + fwd * 4.0
		boulder.scale = Vector3.ONE * 2.4
		boulder.visible = true
		boulder.set_meta("life", 2.6)
		boulder.set_meta("vel", fwd * 128.0)
	feedback_message.emit("Hassas Tekli Kaya Atışı! (R)", true)


func _physics_process(delta: float) -> void:
	barrage_cd = maxf(0.0, barrage_cd - delta)
	scream_cd = maxf(0.0, scream_cd - delta)
	snipe_cd = maxf(0.0, snipe_cd - delta)
	_apply_heat_shader_params(delta)

	if _skill_timer > 0.0:
		_skill_timer = maxf(0.0, _skill_timer - delta)
		skill_progress = 1.0 - (_skill_timer / maxf(0.01, _skill_duration))
		if _skill_timer <= 0.0:
			active_skill = "IDLE"
			skill_progress = 0.0

	for rock in _shrapnel_pool:
		var life := float(rock.get_meta("life", 0.0))
		if life > 0.0:
			life = maxf(0.0, life - delta)
			rock.set_meta("life", life)
			var vel := rock.get_meta("vel", Vector3.ZERO) as Vector3
			vel.y -= 9.8 * delta
			rock.set_meta("vel", vel)
			rock.global_position += vel * delta
			rock.rotate_x(delta * 8.0)
			if life <= 0.0 or rock.global_position.y < 0.0:
				rock.visible = false
				rock.set_meta("life", 0.0)

	if _scream_ring != null:
		var rl := float(_scream_ring.get_meta("life", 0.0))
		if rl > 0.0:
			rl = maxf(0.0, rl - delta)
			_scream_ring.set_meta("life", rl)
			var prog := 1.0 - rl / 1.1
			_scream_ring.scale = Vector3.ONE * (0.8 + prog * 26.0)
			if rl <= 0.0:
				_scream_ring.visible = false

	if is_controlled:
		var inp := Input.get_vector("move_left", "move_right", "move_forward", "move_back")
		var fwd := -global_transform.basis.z
		fwd.y = 0.0
		var right := global_transform.basis.x
		right.y = 0.0
		var move_dir := (right.normalized() * inp.x - fwd.normalized() * inp.y).normalized()
		_step_camera_and_motion(delta, Input.is_action_pressed("boost"), move_dir)
