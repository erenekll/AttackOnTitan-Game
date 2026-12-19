class_name TitanBaseShifter
extends CharacterBody3D
## Ortak 9 Titan (Shifter) temel kontrolcü sınıfı (Godot 4.8).
## Ortak istatistikler (boy, HP, zırh, hız, dayanıklılık), kırılabilir zırh bölgeleri,
## buhar/ısı shader güncellemesi, nesne havuzlu (pooled) VFX yardımcıları ve
## FileAccess.file_exists() korumalı ses kanca yükleyicisi içerir.

signal feedback_message(text: String, is_success: bool)
signal armor_zone_broken(zone_name: String)
signal shifter_hp_changed(current_hp: float, max_hp: float)

const TITAN_MATERIALS := preload("res://scripts/titan_materials.gd")

@export var shifter_id: String = "attack"
@export var display_name: String = "Savaş Titanı"
@export var titan_height_m: float = 15.0
@export var max_hp: float = 1750.0
@export var base_defense_pct: float = 25.0
@export var walk_speed: float = 13.5
@export var sprint_speed: float = 24.5
@export var max_stamina: float = 100.0
@export var gravity: float = 28.0
@export var nape_trait: String = "Standart ense"

var hp: float = 1750.0
var stamina: float = 100.0
var is_controlled: bool = false
var active_skill: String = "IDLE"
var skill_progress: float = 0.0
var armor_zones: Dictionary = {} # zone_name -> integrity (0..100)
var heat_intensity: float = 0.25
var steam_emitting: bool = false

var _manager: Node = null
var _yaw: float = 0.0
var _pitch: float = -0.14
var _skill_timer: float = 0.0
var _skill_duration: float = 0.0
var _skill_impact_fired: bool = false
var _hit_stop_timer: float = 0.0
var _fov_kick: float = 0.0
var _trauma: float = 0.0
var _gait_phase: float = 0.0
var _pulse_time: float = 0.0
var _body_mat: Material = null
var _audio_players: Dictionary = {}
var _vfx_pool_nodes: Array[MeshInstance3D] = []


func _ready() -> void:
	hp = max_hp
	stamina = max_stamina
	_yaw = rotation.y
	add_to_group("titan")
	add_to_group("shifter_titan")
	_on_shifter_ready()


func _on_shifter_ready() -> void:
	pass


func bind_manager(mgr: Node) -> void:
	_manager = mgr


func set_player_control(enabled: bool) -> void:
	is_controlled = enabled
	var cam := get_node_or_null("CameraPivot/Camera3D") as Camera3D
	if enabled and cam != null:
		cam.current = true


func safe_load_audio(key: String, res_path: String) -> AudioStreamPlayer3D:
	var p := AudioStreamPlayer3D.new()
	p.name = "SFX_" + key
	add_child(p)
	if ResourceLoader.exists(res_path) and FileAccess.file_exists(res_path):
		p.stream = load(res_path) as AudioStream
	_audio_players[key] = p
	return p


func play_sfx(key: String) -> void:
	if _audio_players.has(key):
		var p := _audio_players[key] as AudioStreamPlayer3D
		if p != null and p.stream != null:
			p.play()


func register_armor_zone(zone_name: String, integrity: float = 100.0) -> void:
	armor_zones[zone_name] = clampf(integrity, 0.0, 100.0)


func apply_shifter_damage(raw_damage: float, zone_name: String = "nape", is_armor_breaker: bool = false) -> float:
	var dmg: float = maxf(0.0, raw_damage)
	var def_pct: float = base_defense_pct
	if armor_zones.has(zone_name):
		var cur: float = float(armor_zones[zone_name])
		if cur > 0.0:
			if is_armor_breaker:
				var next_val: float = maxf(0.0, cur - dmg * 0.85)
				armor_zones[zone_name] = next_val
				if next_val <= 0.0:
					armor_zone_broken.emit(zone_name)
			def_pct = base_defense_pct
		else:
			def_pct = 0.0
	var final_dmg: float = dmg * (1.0 - clampf(def_pct, 0.0, 95.0) / 100.0)
	hp = maxf(0.0, hp - final_dmg)
	shifter_hp_changed.emit(hp, max_hp)
	return final_dmg


func create_pooled_mesh(mesh: Mesh, mat: Material, max_count: int) -> Array[MeshInstance3D]:
	var arr: Array[MeshInstance3D] = []
	var parent_node: Node = get_parent() if get_parent() != null else self
	for i in range(clampi(max_count, 1, 36)):
		var mi := MeshInstance3D.new()
		mi.mesh = mesh
		mi.material_override = mat
		mi.visible = false
		mi.set_meta("life", 0.0)
		mi.set_meta("vel", Vector3.ZERO)
		parent_node.add_child(mi)
		arr.append(mi)
		_vfx_pool_nodes.append(mi)
	return arr


func start_skill(skill_name: String, duration: float, stamina_cost: float) -> void:
	active_skill = skill_name
	_skill_duration = maxf(0.1, duration)
	_skill_timer = _skill_duration
	_skill_impact_fired = false
	skill_progress = 0.0
	stamina = maxf(0.0, stamina - stamina_cost)


func _apply_heat_shader_params(delta: float) -> void:
	_pulse_time += delta
	if _body_mat is ShaderMaterial:
		var sm := _body_mat as ShaderMaterial
		sm.set_shader_parameter("pulse_time", _pulse_time)
		if sm.get_shader_parameter("ember_intensity") != null:
			sm.set_shader_parameter("ember_intensity", heat_intensity)


func get_stat_summary() -> Dictionary:
	return {
		"id": shifter_id,
		"name": display_name,
		"height_m": titan_height_m,
		"hp": hp,
		"max_hp": max_hp,
		"defense_pct": base_defense_pct,
		"stamina": stamina,
		"max_stamina": max_stamina,
		"nape_trait": nape_trait,
		"active_skill": active_skill,
	}


func _step_camera_and_motion(delta: float, sprinting: bool, move_dir: Vector3) -> void:
	var spd: float = sprint_speed if sprinting else walk_speed
	if move_dir.length_squared() > 0.01:
		velocity.x = lerpf(velocity.x, move_dir.x * spd, clampf(1.0 - exp(-8.5 * delta), 0.1, 1.0))
		velocity.z = lerpf(velocity.z, move_dir.z * spd, clampf(1.0 - exp(-8.5 * delta), 0.1, 1.0))
		_gait_phase += delta * (8.5 if sprinting else 5.2)
	else:
		velocity.x = move_toward(velocity.x, 0.0, 26.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, 26.0 * delta)

	if not is_on_floor():
		velocity.y -= gravity * delta
	elif velocity.y < 0.0:
		velocity.y = -0.1

	_trauma = maxf(0.0, _trauma - delta * 1.4)
	_fov_kick = maxf(0.0, _fov_kick - delta * 22.0)
	var cam := get_node_or_null("CameraPivot/Camera3D") as Camera3D
	if cam != null:
		var shake: float = _trauma * _trauma
		cam.h_offset = (randf() - 0.5) * shake * 0.65
		cam.v_offset = (randf() - 0.5) * shake * 0.52
		cam.fov = lerpf(cam.fov, (86.0 if sprinting else 76.0) + _fov_kick, 1.0 - exp(-8.0 * delta))

	move_and_slide()
