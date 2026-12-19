class_name TitanTransformationManager
extends Node3D
## Eren'in Savaş Titanı (Attack Titan) dönüşüm sinematiği ve sarı yıldırım yöneticisi (Godot 4.8).
## - T tuşu: El ısırma -> 0.15s hit-stop (%15 zaman) -> gökten çok kollu HDR sarı yıldırım
##   (#FFD700 / #FFFFFF) -> krater/şok halkası/taş/buhar -> Titan yükseliş ve kükreme -> oynanabilir form.
## - Eksik ses dosyaları oyunu çökertmez (ResourceLoader.exists + FileAccess.file_exists guard).

signal form_changed(is_titan: bool)
signal flash_alpha_changed(alpha: float)
signal feedback_emitted(text: String, is_success: bool)

const EREN_TITAN_SCENE := preload("res://scenes/eren_titan.tscn")

const BITE_END: float = 0.48
const HIT_STOP_REAL_SEC: float = 0.15
const HIT_STOP_TIME_SCALE: float = 0.15
const LIGHTNING_END: float = 1.55
const RISE_ROAR_END: float = 2.85

const SOUND_PATHS := {
	"bite": "res://audio/transform_bite.wav",
	"lightning": "res://audio/transform_lightning.wav",
	"roar": "res://audio/eren_titan_roar.wav",
	"step": "res://audio/titan_step.wav",
	"punch": "res://audio/titan_punch.wav",
}

var phase: String = "IDLE" # IDLE, BITE_HAND, HIT_STOP, LIGHTNING_STRIKE, RISE_ROAR, TITAN_ACTIVE
var is_titan_form: bool = false
var flash_alpha: float = 0.0
var transform_time: float = 0.0

var _player: CharacterBody3D
var _active_titan: CharacterBody3D
var _lightning_group: Node3D
var _shock_ring: MeshInstance3D
var _crater_mesh: MeshInstance3D
var _steam_particles: GPUParticles3D
var _debris_particles: GPUParticles3D
var _audio_players: Dictionary = {}
var _hit_stop_real_left: float = 0.0
var _last_ticks_ms: int = 0
var _roar_played: bool = false
var _lightning_played: bool = false
var _base_fov: float = 75.0
var _noise := FastNoiseLite.new()


func _ready() -> void:
	_noise.noise_type = FastNoiseLite.TYPE_PERLIN
	_noise.frequency = 3.2
	_build_vfx_pool()
	_build_audio_hooks()
	_last_ticks_ms = Time.get_ticks_msec()


func attach_player(player_node: CharacterBody3D) -> void:
	_player = player_node


func try_toggle_transform() -> void:
	if _player == null:
		return
	if is_titan_form and _active_titan != null and is_instance_valid(_active_titan):
		eject_to_human("manual")
		return
	if phase != "IDLE":
		return
	start_transformation()


func start_transformation() -> void:
	if _player == null:
		return
	phase = "BITE_HAND"
	transform_time = 0.0
	_roar_played = false
	_lightning_played = false
	_hit_stop_real_left = 0.0
	flash_alpha = 0.0
	var cam := _player.get_node_or_null("CameraPivot/Camera3D") as Camera3D
	if cam != null:
		_base_fov = cam.fov
	global_position = _player.global_position
	_play_sound("bite", _player.global_position)
	feedback_emitted.emit("Eren elini ısırdı — Altın yıldırım yaklaşıyor!", true)


func eject_to_human(reason: String = "manual") -> void:
	var spawn_pos: Vector3 = _player.global_position
	if _active_titan != null and is_instance_valid(_active_titan):
		spawn_pos = _active_titan.global_position + Vector3(0.0, 12.2, 0.0)
		_spawn_steam_and_shock(_active_titan.global_position, 0.75)
		_active_titan.queue_free()
		_active_titan = null

	is_titan_form = false
	phase = "IDLE"
	Engine.time_scale = 1.0
	flash_alpha = 0.25
	flash_alpha_changed.emit(flash_alpha)

	if _player != null:
		_player.visible = true
		_player.global_position = spawn_pos
		_player.velocity = Vector3(0.0, 11.5, 0.0)
		var cam := _player.get_node_or_null("CameraPivot/Camera3D") as Camera3D
		if cam != null:
			cam.current = true
			cam.fov = _base_fov
	form_changed.emit(false)
	var msg: String = "Titan enerjisi tükendi — Enseden buharla çıkış!" if reason == "stamina_empty" else "Savaş Titanı formundan çıkıldı."
	feedback_emitted.emit(msg, reason == "manual")


func get_active_titan() -> CharacterBody3D:
	return _active_titan


func get_flash_alpha() -> float:
	return flash_alpha


func _process(_raw_unused: float) -> void:
	var now_ms: int = Time.get_ticks_msec()
	var real_dt: float = clampf(float(now_ms - _last_ticks_ms) * 0.001, 0.0, 0.1)
	_last_ticks_ms = now_ms

	if flash_alpha > 0.0 and phase != "HIT_STOP":
		flash_alpha = maxf(0.0, flash_alpha - real_dt * 1.85)
		flash_alpha_changed.emit(flash_alpha)

	if phase == "IDLE" or phase == "TITAN_ACTIVE" or _player == null:
		if _shock_ring != null and _shock_ring.visible:
			_shock_ring.scale += Vector3(real_dt * 18.0, 0.0, real_dt * 18.0)
			if _shock_ring.scale.x > 16.0:
				_shock_ring.visible = false
		return

	transform_time += real_dt
	var cam := _player.get_node_or_null("CameraPivot/Camera3D") as Camera3D

	if phase == "BITE_HAND":
		var u: float = clampf(transform_time / BITE_END, 0.0, 1.0)
		if cam != null:
			cam.fov = lerpf(_base_fov, 50.0, u * u * (3.0 - 2.0 * u))
		if transform_time >= BITE_END:
			phase = "HIT_STOP"
			_hit_stop_real_left = HIT_STOP_REAL_SEC
			Engine.time_scale = HIT_STOP_TIME_SCALE
			flash_alpha = 0.96
			flash_alpha_changed.emit(flash_alpha)
			_show_lightning(true, _player.global_position)
			if not _lightning_played:
				_lightning_played = true
				_play_sound("lightning", _player.global_position)
	elif phase == "HIT_STOP":
		_hit_stop_real_left -= real_dt
		if _hit_stop_real_left <= 0.0:
			Engine.time_scale = 1.0
			phase = "LIGHTNING_STRIKE"
			_spawn_titan_body(_player.global_position, _player.rotation.y)
			_spawn_steam_and_shock(_player.global_position, 1.0)
			feedback_emitted.emit("SARI YILDIRIM! Savaş Titanı doğuyor!", true)
	elif phase == "LIGHTNING_STRIKE":
		var u: float = clampf((transform_time - BITE_END - HIT_STOP_REAL_SEC) / (LIGHTNING_END - BITE_END), 0.0, 1.0)
		if cam != null:
			cam.fov = lerpf(50.0, 100.0, 1.0 - pow(1.0 - u, 2.5))
			_apply_trauma_shake(cam, 1.0 - u * 0.3, transform_time)
		if _active_titan != null and is_instance_valid(_active_titan):
			_active_titan.scale = Vector3.ONE * lerpf(0.18, 1.0, u)
		if _shock_ring != null and _shock_ring.visible:
			_shock_ring.scale = Vector3(1.0 + u * 12.0, 1.0, 1.0 + u * 12.0)
		if u >= 1.0:
			phase = "RISE_ROAR"
			_show_lightning(false, _player.global_position)
			if not _roar_played:
				_roar_played = true
				_play_sound("roar", _player.global_position)
			if _active_titan != null and _active_titan.has_method("trigger_transformation_roar"):
				_active_titan.call("trigger_transformation_roar")
			feedback_emitted.emit("SAVAŞ TİTANI KÜKRÜYOR!", true)
	elif phase == "RISE_ROAR":
		var u: float = clampf((transform_time - LIGHTNING_END) / (RISE_ROAR_END - LIGHTNING_END), 0.0, 1.0)
		if _active_titan != null and is_instance_valid(_active_titan):
			var t_cam := _active_titan.get_node_or_null("CameraPivot/Camera3D") as Camera3D
			if t_cam != null:
				t_cam.current = true
				t_cam.fov = lerpf(100.0, 78.0, u)
				_apply_trauma_shake(t_cam, (1.0 - u) * 0.9, transform_time)
		if u >= 1.0:
			phase = "TITAN_ACTIVE"
			is_titan_form = true
			Engine.time_scale = 1.0
			if _player != null:
				_player.visible = false
			if _active_titan != null and _active_titan.has_method("set_player_control"):
				_active_titan.call("set_player_control", true)
			form_changed.emit(true)
			feedback_emitted.emit("Savaş Titanı Kontrolünde! Sol Tık Kombo · E Sertleşme · Q Kükreme · Shift Koşu", true)


func _spawn_titan_body(pos: Vector3, yaw: float) -> void:
	if _active_titan != null and is_instance_valid(_active_titan):
		_active_titan.queue_free()
	var inst := EREN_TITAN_SCENE.instantiate() as CharacterBody3D
	inst.name = "ErenAttackTitan"
	inst.global_position = pos
	inst.rotation.y = yaw
	inst.scale = Vector3.ONE * 0.2
	if inst.has_method("bind_manager"):
		inst.call("bind_manager", self)
	if inst.has_signal("feedback_message"):
		inst.connect("feedback_message", func(t: String, ok: bool) -> void: feedback_emitted.emit(t, ok))
	get_tree().current_scene.add_child(inst)
	_active_titan = inst


func _spawn_steam_and_shock(pos: Vector3, power: float) -> void:
	if _shock_ring != null:
		_shock_ring.global_position = pos + Vector3(0.0, 0.25, 0.0)
		_shock_ring.scale = Vector3.ONE * 0.8
		_shock_ring.visible = true
	if _crater_mesh != null:
		_crater_mesh.global_position = pos + Vector3(0.0, 0.08, 0.0)
		_crater_mesh.visible = true
	if _steam_particles != null:
		_steam_particles.global_position = pos + Vector3(0.0, 1.5, 0.0)
		_steam_particles.amount_ratio = clampf(power, 0.35, 1.0)
		_steam_particles.restart()
		_steam_particles.emitting = true
	if _debris_particles != null:
		_debris_particles.global_position = pos + Vector3(0.0, 0.5, 0.0)
		_debris_particles.restart()
		_debris_particles.emitting = true


func _show_lightning(visible_flag: bool, pos: Vector3) -> void:
	if _lightning_group == null:
		return
	_lightning_group.global_position = pos
	_lightning_group.visible = visible_flag


func _apply_trauma_shake(cam: Camera3D, trauma: float, t: float) -> void:
	var shake: float = clampf(trauma, 0.0, 1.0)
	shake = shake * shake
	cam.h_offset = _noise.get_noise_1d(t * 28.0) * shake * 1.15
	cam.v_offset = _noise.get_noise_1d(t * 31.0 + 47.0) * shake * 0.92


func _build_vfx_pool() -> void:
	# Çok kollu parlak altın-beyaz yıldırım demeti (#FFD700 / #FFFFFF)
	_lightning_group = Node3D.new()
	_lightning_group.name = "GoldenLightningForks"
	_lightning_group.visible = false
	add_child(_lightning_group)

	var gold_mat := StandardMaterial3D.new()
	gold_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	gold_mat.albedo_color = Color(1.0, 0.84, 0.0, 0.95)
	gold_mat.emission_enabled = true
	gold_mat.emission = Color(1.0, 0.84, 0.0)
	gold_mat.emission_energy_multiplier = 4.2
	gold_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	gold_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD

	var core_mat := StandardMaterial3D.new()
	core_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	core_mat.albedo_color = Color(1.0, 1.0, 1.0, 1.0)
	core_mat.emission_enabled = true
	core_mat.emission = Color(1.0, 1.0, 1.0)
	core_mat.emission_energy_multiplier = 6.0
	core_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD

	for i in range(6):
		var bolt := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = 0.25 if i == 0 else 0.14
		cyl.bottom_radius = 0.65 if i == 0 else 0.22
		cyl.height = 95.0 if i == 0 else 58.0
		cyl.radial_segments = 8
		bolt.mesh = cyl
		bolt.material_override = core_mat if i == 0 else gold_mat
		var angle: float = float(i) * (TAU / 5.0)
		bolt.position = Vector3(0.0, 47.5, 0.0) if i == 0 else Vector3(cos(angle) * 3.8, 30.0, sin(angle) * 3.8)
		if i > 0:
			bolt.rotation_degrees = Vector3(sin(angle) * 18.0, 0.0, -cos(angle) * 18.0)
		_lightning_group.add_child(bolt)

	# Yerde dairesel şok halkası
	_shock_ring = MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 1.6
	torus.outer_radius = 2.4
	torus.rings = 32
	torus.ring_segments = 8
	var s_mat := StandardMaterial3D.new()
	s_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	s_mat.albedo_color = Color(1.0, 0.88, 0.35, 0.82)
	s_mat.emission_enabled = true
	s_mat.emission = Color(1.0, 0.82, 0.25)
	s_mat.emission_energy_multiplier = 2.6
	s_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	s_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	_shock_ring.mesh = torus
	_shock_ring.material_override = s_mat
	_shock_ring.visible = false
	add_child(_shock_ring)

	# Krater izi
	_crater_mesh = MeshInstance3D.new()
	var disc := CylinderMesh.new()
	disc.top_radius = 8.5
	disc.bottom_radius = 9.0
	disc.height = 0.14
	var c_mat := StandardMaterial3D.new()
	c_mat.albedo_color = Color(0.16, 0.14, 0.12, 0.72)
	c_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	c_mat.roughness = 0.95
	_crater_mesh.mesh = disc
	_crater_mesh.material_override = c_mat
	_crater_mesh.visible = false
	add_child(_crater_mesh)

	# Yoğun sıcak buhar GPUParticles3D
	_steam_particles = GPUParticles3D.new()
	_steam_particles.one_shot = true
	_steam_particles.emitting = false
	_steam_particles.amount = 64
	_steam_particles.lifetime = 2.4
	_steam_particles.explosiveness = 0.78
	var steam_pm := ParticleProcessMaterial.new()
	steam_pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	steam_pm.emission_sphere_radius = 4.5
	steam_pm.direction = Vector3(0.0, 1.0, 0.0)
	steam_pm.spread = 58.0
	steam_pm.initial_velocity_min = 4.5
	steam_pm.initial_velocity_max = 14.0
	steam_pm.gravity = Vector3(0.0, 2.8, 0.0)
	steam_pm.scale_min = 1.6
	steam_pm.scale_max = 4.2
	_steam_particles.process_material = steam_pm
	var puff := SphereMesh.new()
	puff.radius = 1.2
	puff.height = 2.4
	var puff_mat := StandardMaterial3D.new()
	puff_mat.albedo_color = Color(0.95, 0.94, 0.90, 0.56)
	puff_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	puff_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	puff.material = puff_mat
	_steam_particles.draw_pass_1 = puff
	add_child(_steam_particles)

	# Parçalanan taş enkazı GPUParticles3D
	_debris_particles = GPUParticles3D.new()
	_debris_particles.one_shot = true
	_debris_particles.emitting = false
	_debris_particles.amount = 42
	_debris_particles.lifetime = 1.5
	_debris_particles.explosiveness = 0.92
	var deb_pm := ParticleProcessMaterial.new()
	deb_pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	deb_pm.emission_sphere_radius = 3.2
	deb_pm.direction = Vector3(0.0, 1.0, 0.0)
	deb_pm.spread = 65.0
	deb_pm.initial_velocity_min = 11.0
	deb_pm.initial_velocity_max = 26.0
	deb_pm.gravity = Vector3(0.0, -26.0, 0.0)
	_debris_particles.process_material = deb_pm
	var rock := BoxMesh.new()
	rock.size = Vector3(0.75, 0.6, 0.85)
	var rock_mat := StandardMaterial3D.new()
	rock_mat.albedo_color = Color(0.32, 0.29, 0.26)
	rock_mat.roughness = 0.92
	rock.material = rock_mat
	_debris_particles.draw_pass_1 = rock
	add_child(_debris_particles)


func _build_audio_hooks() -> void:
	for key in SOUND_PATHS.keys():
		var p := AudioStreamPlayer3D.new()
		p.name = "Sound_%s" % str(key)
		var path: String = str(SOUND_PATHS[key])
		if ResourceLoader.exists(path) and FileAccess.file_exists(path):
			p.stream = load(path) as AudioStream
		add_child(p)
		_audio_players[key] = p


func _play_sound(key: String, world_pos: Vector3) -> void:
	var p: AudioStreamPlayer3D = _audio_players.get(key) as AudioStreamPlayer3D
	if p != null and p.stream != null:
		p.global_position = world_pos
		p.play()
