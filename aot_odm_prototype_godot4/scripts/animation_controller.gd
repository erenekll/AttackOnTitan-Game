extends AnimationTree
## Attack on Titan tarzı geliştirilmiş prosedürel / AnimationPlayer / Skeleton3D animasyon kontrolcüsü (Godot 4.8).
##
## Her türlü karakterde çalışır:
## 1) PlaceholderRig: 5 tam AnimationPlayer klibi (IDLE, RUN, AIR_GLIDE, GRAPPLE_PULL, SPIN_SLASH)
## 2) Özel .glb/.fbx/.obj içinde AnimationPlayer varsa klipleri otomatik eşleştirip oynatır
## 3) Özel .glb/.fbx içinde Skeleton3D varsa gömülü animasyon olmasa bile kemikleri
##    (kalça, omurga, kafa, kol, önkol, uyluk, baldır) kodla canlı animasyona sokar
## 4) Tüm karakterlerde (düz statik mesh dahil) adım zıplaması, omuz/kalça salınımı,
##    nefes hareketi, öne yatma, rüzgar salınımı, pelerin dalgası ve helisel SPIN_SLASH çalışır.

@export var use_external_animations: bool = false
@export var max_bank_roll_deg: float = 38.0
@export var max_air_pitch_deg: float = 38.0
@export var tilt_smoothing: float = 9.5
@export var spin_slash_roll_speed_deg: float = 1080.0

@onready var _player: CharacterBody3D = get_parent() as CharacterBody3D
@onready var _model_pivot: Node3D = get_parent().get_node_or_null("ModelPivot") as Node3D
@onready var _anim_player: AnimationPlayer = get_parent().get_node_or_null("AnimationPlayer") as AnimationPlayer

var _playback: AnimationNodeStateMachinePlayback
var _spin_roll_angle: float = 0.0
var _spin_yaw_angle: float = 0.0
var _current_pitch: float = 0.0
var _current_roll: float = 0.0
var _current_stride_yaw: float = 0.0
var _current_bob_y: float = 0.0
var _current_sway_x: float = 0.0
var _last_state: String = ""
var _gait_phase: float = 0.0
var _flutter_time: float = 0.0
var _cloak_node: Node3D
var _slash_ring: MeshInstance3D

# Özel model (.glb / .fbx / .obj) için otomatik animasyon ve iskelet (Skeleton3D) takibi
var _custom_model_scanned: bool = false
var _custom_anim_player: AnimationPlayer
var _custom_clip_map: Dictionary = {} # state_name -> anim_name
var _custom_last_clip: String = ""
var _custom_skeleton: Skeleton3D
var _bone_indices: Dictionary = {} # slot_name -> int
var _bone_rest_rots: Dictionary = {} # slot_name -> Quaternion
var _bone_rest_hip_pos: Vector3 = Vector3.ZERO
var _has_hip_rest_pos: bool = false
var _proc_rig_joints: Dictionary = {}
var _proc_hips_base_y: float = 0.84
var _blade_glint_l: MeshInstance3D
var _blade_glint_r: MeshInstance3D
var _blade_glint_timer: float = 0.0
var _prev_blades_drawn: bool = false
var _slash_helix_a: MeshInstance3D
var _slash_helix_b: MeshInstance3D
var _shock_ring: MeshInstance3D
var _shock_ring_timer: float = 0.0
var _spine_twist_deg: float = 0.0


func _ready() -> void:
	if _anim_player == null or _model_pivot == null:
		return

	_cloak_node = _model_pivot.get_node_or_null("PlaceholderRig/Torso/GreenCloak") as Node3D
	_build_slash_ring()

	if not use_external_animations:
		_build_placeholder_animations()

	_setup_state_machine()
	active = true
	_playback = get("parameters/playback") as AnimationNodeStateMachinePlayback
	if _playback != null:
		_playback.start("IDLE")


func _physics_process(delta: float) -> void:
	if _player == null or _model_pivot == null:
		return

	# Player._ready() alt düğümlerden sonra çalıştığı için CustomModel'i ilk fizik karesinde tara
	if not _custom_model_scanned:
		_try_bind_custom_model()

	var state_name: String = str(_player.call("get_state_name"))
	var vel: Vector3 = _player.velocity
	var horiz_speed: float = Vector2(vel.x, vel.z).length()
	var total_speed: float = vel.length()

	# Koşu ve nefes fazı
	if state_name == "RUN":
		_gait_phase += delta * clampf(horiz_speed * 1.15, 5.5, 15.0)
	elif state_name == "GRAPPLE_PULL" or state_name == "AIR_GLIDE":
		_gait_phase += delta * clampf(3.0 + total_speed * 0.14, 3.0, 9.0)
	elif state_name == "SPIN_SLASH" or state_name == "COMBO_1" or state_name == "COMBO_2" or state_name == "COMBO_3":
		_gait_phase += delta * 18.0
	else:
		_gait_phase += delta * 2.1

	_update_state_machine(state_name, vel)
	_update_custom_embedded_animation(state_name, horiz_speed, total_speed)
	_update_custom_skeleton_procedural(state_name, horiz_speed, total_speed, delta)
	_update_proc_rig_animation(state_name, horiz_speed, total_speed, delta)
	_update_procedural_body_motion(state_name, vel, delta)
	_update_layered_spine_and_follow_through(state_name, vel, delta)
	_update_cloak_flutter(state_name, total_speed, delta)
	_update_slash_ring(state_name, delta)


func _try_bind_custom_model() -> void:
	var proc_node: Node = _model_pivot.get_node_or_null("ProceduralRig")
	if proc_node != null:
		_custom_model_scanned = true
		if proc_node.has_meta("rig_joints"):
			_proc_rig_joints = proc_node.get_meta("rig_joints")
			var hips_node: Node3D = _proc_rig_joints.get("hips") as Node3D
			if hips_node != null:
				_proc_hips_base_y = hips_node.position.y
			_build_blade_glints()
		return

	var custom_node: Node = _model_pivot.get_node_or_null("CustomModel")
	if custom_node == null:
		return
	_custom_model_scanned = true

	# 1) Gömülü AnimationPlayer varsa bul ve klipleri eşleştir
	_custom_anim_player = _find_node_of_type(custom_node, "AnimationPlayer") as AnimationPlayer
	if _custom_anim_player != null:
		_map_custom_clips(_custom_anim_player)

	# 2) Skeleton3D varsa insansı kemikleri otomatik bağla
	_custom_skeleton = _find_node_of_type(custom_node, "Skeleton3D") as Skeleton3D
	if _custom_skeleton != null:
		_bind_humanoid_bones(_custom_skeleton)


func _set_proc_joint(joint_name: String, euler_deg: Vector3, blend: float) -> void:
	var n: Node3D = _proc_rig_joints.get(joint_name) as Node3D
	if n == null:
		return
	n.rotation.x = lerp_angle(n.rotation.x, deg_to_rad(euler_deg.x), blend)
	n.rotation.y = lerp_angle(n.rotation.y, deg_to_rad(euler_deg.y), blend)
	n.rotation.z = lerp_angle(n.rotation.z, deg_to_rad(euler_deg.z), blend)


func _update_proc_rig_animation(state_name: String, horiz_speed: float, total_speed: float, delta: float) -> void:
	if _proc_rig_joints.is_empty():
		return

	_sync_blade_visibility(delta)

	var blend: float = clampf(1.0 - exp(-15.0 * delta), 0.08, 1.0)
	var s: float = sin(_gait_phase)
	var c: float = cos(_gait_phase)
	var run_amp: float = clampf(horiz_speed / 10.5, 0.45, 1.2)
	var hips_node: Node3D = _proc_rig_joints.get("hips") as Node3D
	var hip_y_target: float = _proc_hips_base_y
	_flutter_time += delta * (2.6 + clampf(total_speed * 0.45, 0.0, 18.0))
	var wave1: float = sin(_flutter_time * 1.45)
	var wave2: float = sin(_flutter_time * 1.45 - 0.95)
	var wave3: float = sin(_flutter_time * 1.45 - 1.90)
	var blades_out: bool = true
	if _player.has_method("are_blades_drawn"):
		blades_out = bool(_player.call("are_blades_drawn"))

	# DİKKAT (Godot 4 Sağ El Kuralı, Ön = -Z, Arka = +Z):
	# - Aşağı sarkan pelerin / saç / etek / diz / bacak için NEGATİF rotation.x -> ARKAYA (+Z) gider!
	# - Yukarı bakan bel / gövde / göğüs / kafa için NEGATİF rotation.x -> ÖNE (-Z) eğilir!
	# - Sol kolu dışa (-X) açmak için NEGATİF rotation.z, Sağ kolu dışa (+X) açmak için POZİTİF rotation.z!
	# - Dirseği öne bükmek için POZİTİF rotation.x!
	# - Ayak bileği / parmak ucu (-Z ileri): POZİTİF X = uç YUKARI, NEGATİF X = uç AŞAĞI!
	match state_name:
		"IDLE":
			var breath: float = sin(_gait_phase)
			hip_y_target = _proc_hips_base_y + breath * 0.015
			_set_proc_joint("waist", Vector3(-1.5 - breath * 0.9, breath * 1.8, 0.0), blend)
			_set_proc_joint("torso", Vector3(-2.0 - breath * 1.2, -breath * 1.0, 0.0), blend)
			_set_proc_joint("chest", Vector3(-breath * 1.8, breath * 1.5, 0.0), blend)
			_set_proc_joint("neck", Vector3(1.5 + breath * 0.8, c * 1.8, 0.0), blend)
			_set_proc_joint("head", Vector3(2.5 + breath * 1.0, c * 4.0, 0.0), blend)
			_set_proc_joint("hair_back", Vector3(-8.0 - wave1 * 3.5, 0.0, c * 2.0), blend)
			_set_proc_joint("skirt_l", Vector3(-3.0, 0.0, -5.0 - breath * 1.5), blend)
			_set_proc_joint("skirt_r", Vector3(-3.0, 0.0, 5.0 + breath * 1.5), blend)
			_set_proc_joint("l_clavicle", Vector3(0.0, 0.0, -2.0 - breath * 1.2), blend)
			_set_proc_joint("r_clavicle", Vector3(0.0, 0.0, 2.0 + breath * 1.2), blend)
			# Kılıç çekiliyken eller hafif yukarı-dışa hazır duruşta (kılıçlar arkadan çok net görünür!)
			var ready_pitch: float = 16.0 if blades_out else -6.0
			var ready_flare: float = 24.0 if blades_out else 13.0
			var ready_elbow: float = 38.0 if blades_out else 18.0
			_set_proc_joint("l_shoulder", Vector3(ready_pitch, 0.0, -ready_flare - breath * 2.0), blend)
			_set_proc_joint("l_elbow", Vector3(ready_elbow, 0.0, 0.0), blend)
			_set_proc_joint("l_wrist", Vector3(-8.0 if blades_out else 0.0, 10.0 if blades_out else 0.0, -10.0 if blades_out else 0.0), blend)
			_set_proc_joint("r_shoulder", Vector3(ready_pitch, 0.0, ready_flare + breath * 2.0), blend)
			_set_proc_joint("r_elbow", Vector3(ready_elbow, 0.0, 0.0), blend)
			_set_proc_joint("r_wrist", Vector3(-8.0 if blades_out else 0.0, -10.0 if blades_out else 0.0, 10.0 if blades_out else 0.0), blend)
			_set_proc_joint("scabbard_l", Vector3(-10.0, 8.0, -8.0), blend)
			_set_proc_joint("scabbard_r", Vector3(-10.0, -8.0, 8.0), blend)
			_set_proc_joint("l_hip", Vector3(5.0, 0.0, -3.5), blend)
			_set_proc_joint("l_knee", Vector3(-8.0, 0.0, 0.0), blend)
			_set_proc_joint("l_ankle", Vector3(3.0, 0.0, 3.5), blend)
			_set_proc_joint("l_toe", Vector3(0.0, 0.0, 0.0), blend)
			_set_proc_joint("r_hip", Vector3(-4.0, 0.0, 3.5), blend)
			_set_proc_joint("r_knee", Vector3(-8.0, 0.0, 0.0), blend)
			_set_proc_joint("r_ankle", Vector3(12.0, 0.0, -3.5), blend)
			_set_proc_joint("r_toe", Vector3(-4.0, 0.0, 0.0), blend)
			_set_proc_joint("cape_upper", Vector3(-10.0 - wave1 * 3.5, 0.0, c * 2.0), blend)
			_set_proc_joint("cape_mid", Vector3(-8.0 - wave2 * 5.0, 0.0, -s * 2.5), blend)
			_set_proc_joint("cape_lower", Vector3(-6.0 - wave3 * 7.0, 0.0, wave2 * 3.5), blend)
		"RUN":
			# İpeksi çok eklemli AoT sprint: bel/göğüs karşı burulma, diz + ayak bileği + parmak ucu itişi
			hip_y_target = _proc_hips_base_y + absf(s) * 0.072 * run_amp - 0.025
			_set_proc_joint("waist", Vector3(-6.0 * run_amp, -s * 7.0 * run_amp, c * 2.5), blend)
			_set_proc_joint("torso", Vector3(-10.0 * run_amp, s * 9.0 * run_amp, -c * 2.0), blend)
			_set_proc_joint("chest", Vector3(-8.0 * run_amp, s * 13.0 * run_amp, c * 3.0), blend)
			_set_proc_joint("neck", Vector3(10.0 * run_amp, -s * 6.0, 0.0), blend)
			_set_proc_joint("head", Vector3(14.0 * run_amp, -s * 7.0, 0.0), blend)
			_set_proc_joint("hair_back", Vector3(-28.0 - wave1 * 9.0, 0.0, s * 6.0), blend)
			_set_proc_joint("skirt_l", Vector3(-14.0 - maxf(0.0, -s) * 16.0, 0.0, -10.0), blend)
			_set_proc_joint("skirt_r", Vector3(-14.0 - maxf(0.0, s) * 16.0, 0.0, 10.0), blend)
			_set_proc_joint("l_clavicle", Vector3(0.0, -s * 8.0 * run_amp, -4.0), blend)
			_set_proc_joint("r_clavicle", Vector3(0.0, -s * 8.0 * run_amp, 4.0), blend)
			_set_proc_joint("l_hip", Vector3(s * 50.0 * run_amp, 0.0, -2.0), blend)
			_set_proc_joint("l_knee", Vector3(-maxf(0.0, -s) * 76.0 * run_amp - 8.0, 0.0, 0.0), blend)
			_set_proc_joint("l_ankle", Vector3(maxf(0.0, s) * 18.0 - maxf(0.0, -s) * 24.0, 0.0, 0.0), blend)
			_set_proc_joint("l_toe", Vector3(maxf(0.0, -s) * 28.0, 0.0, 0.0), blend)
			_set_proc_joint("r_hip", Vector3(-s * 50.0 * run_amp, 0.0, 2.0), blend)
			_set_proc_joint("r_knee", Vector3(-maxf(0.0, s) * 76.0 * run_amp - 8.0, 0.0, 0.0), blend)
			_set_proc_joint("r_ankle", Vector3(maxf(0.0, -s) * 18.0 - maxf(0.0, s) * 24.0, 0.0, 0.0), blend)
			_set_proc_joint("r_toe", Vector3(maxf(0.0, s) * 28.0, 0.0, 0.0), blend)
			var arm_base_pitch: float = -22.0 if blades_out else -8.0
			var arm_flare: float = 26.0 if blades_out else 16.0
			_set_proc_joint("l_shoulder", Vector3(arm_base_pitch - s * 28.0 * run_amp, 0.0, -arm_flare), blend)
			_set_proc_joint("l_elbow", Vector3(38.0 + maxf(0.0, -s) * 18.0, 0.0, 0.0), blend)
			_set_proc_joint("l_wrist", Vector3(-12.0 + s * 8.0, 14.0 if blades_out else 0.0, -8.0), blend)
			_set_proc_joint("r_shoulder", Vector3(arm_base_pitch + s * 28.0 * run_amp, 0.0, arm_flare), blend)
			_set_proc_joint("r_elbow", Vector3(38.0 + maxf(0.0, s) * 18.0, 0.0, 0.0), blend)
			_set_proc_joint("r_wrist", Vector3(-12.0 - s * 8.0, -14.0 if blades_out else 0.0, 8.0), blend)
			_set_proc_joint("scabbard_l", Vector3(-14.0 + s * 5.0, 8.0, -10.0), blend)
			_set_proc_joint("scabbard_r", Vector3(-14.0 - s * 5.0, -8.0, 10.0), blend)
			# 3 parçalı S-dalgası pelerin (hepsi negatif X -> arkaya doğru süzülür)
			_set_proc_joint("cape_upper", Vector3(-34.0 - wave1 * 7.0, 0.0, s * 4.5), blend)
			_set_proc_joint("cape_mid", Vector3(-18.0 - wave2 * 10.0, 0.0, c * 6.5), blend)
			_set_proc_joint("cape_lower", Vector3(-10.0 - wave3 * 13.0, 0.0, -s * 8.0), blend)
		"JUMP":
			# Patlayıcı zıplama: diz göğüste, arka bacak uzanmış ve parmak uçları aşağı dönük
			hip_y_target = _proc_hips_base_y + 0.06
			_set_proc_joint("waist", Vector3(-6.0, 0.0, 0.0), blend)
			_set_proc_joint("torso", Vector3(-8.0, 0.0, 0.0), blend)
			_set_proc_joint("chest", Vector3(-6.0, 0.0, 0.0), blend)
			_set_proc_joint("neck", Vector3(8.0, 0.0, 0.0), blend)
			_set_proc_joint("head", Vector3(10.0, 0.0, 0.0), blend)
			_set_proc_joint("hair_back", Vector3(-20.0 - wave1 * 6.0, 0.0, c * 3.0), blend)
			_set_proc_joint("skirt_l", Vector3(-22.0, 0.0, -18.0), blend)
			_set_proc_joint("skirt_r", Vector3(-14.0, 0.0, 16.0), blend)
			_set_proc_joint("l_clavicle", Vector3(0.0, 0.0, -8.0), blend)
			_set_proc_joint("r_clavicle", Vector3(0.0, 0.0, 8.0), blend)
			_set_proc_joint("l_shoulder", Vector3(36.0, 0.0, -34.0), blend)
			_set_proc_joint("l_elbow", Vector3(44.0, 0.0, 0.0), blend)
			_set_proc_joint("l_wrist", Vector3(-12.0, 14.0, -12.0), blend)
			_set_proc_joint("r_shoulder", Vector3(26.0, 0.0, 34.0), blend)
			_set_proc_joint("r_elbow", Vector3(40.0, 0.0, 0.0), blend)
			_set_proc_joint("r_wrist", Vector3(-12.0, -14.0, 12.0), blend)
			_set_proc_joint("scabbard_l", Vector3(-18.0, 10.0, -14.0), blend)
			_set_proc_joint("scabbard_r", Vector3(-18.0, -10.0, 14.0), blend)
			_set_proc_joint("l_hip", Vector3(58.0, 0.0, -4.0), blend)
			_set_proc_joint("l_knee", Vector3(-88.0, 0.0, 0.0), blend)
			_set_proc_joint("l_ankle", Vector3(-24.0, 0.0, 0.0), blend)
			_set_proc_joint("l_toe", Vector3(-14.0, 0.0, 0.0), blend)
			_set_proc_joint("r_hip", Vector3(-26.0, 0.0, 4.0), blend)
			_set_proc_joint("r_knee", Vector3(-34.0, 0.0, 0.0), blend)
			_set_proc_joint("r_ankle", Vector3(-32.0, 0.0, 0.0), blend)
			_set_proc_joint("r_toe", Vector3(-18.0, 0.0, 0.0), blend)
			_set_proc_joint("cape_upper", Vector3(-24.0 - wave1 * 6.0, 0.0, c * 4.0), blend)
			_set_proc_joint("cape_mid", Vector3(-16.0 - wave2 * 9.0, 0.0, s * 6.0), blend)
			_set_proc_joint("cape_lower", Vector3(-10.0 - wave3 * 12.0, 0.0, -c * 7.0), blend)
		"LAND":
			# Yumuşak darbe emen çömelme (0 -> derin çömelme -> dikleşme)
			var lprog: float = 0.5
			if _player.has_method("get_land_progress"):
				lprog = float(_player.call("get_land_progress"))
			var crouch: float = sin(lprog * PI)
			var fast_blend: float = clampf(1.0 - exp(-22.0 * delta), 0.16, 1.0)
			hip_y_target = _proc_hips_base_y - 0.18 * crouch
			_set_proc_joint("waist", Vector3(-14.0 * crouch, 0.0, 0.0), fast_blend)
			_set_proc_joint("torso", Vector3(-12.0 * crouch, 0.0, 0.0), fast_blend)
			_set_proc_joint("chest", Vector3(-8.0 * crouch, 0.0, 0.0), fast_blend)
			_set_proc_joint("neck", Vector3(14.0 * crouch, 0.0, 0.0), fast_blend)
			_set_proc_joint("head", Vector3(18.0 * crouch, 0.0, 0.0), fast_blend)
			_set_proc_joint("hair_back", Vector3(-14.0 - 18.0 * crouch, 0.0, 0.0), fast_blend)
			_set_proc_joint("skirt_l", Vector3(-16.0 * crouch, 0.0, -18.0 * crouch), fast_blend)
			_set_proc_joint("skirt_r", Vector3(-16.0 * crouch, 0.0, 18.0 * crouch), fast_blend)
			_set_proc_joint("l_clavicle", Vector3(0.0, 0.0, -6.0 * crouch), fast_blend)
			_set_proc_joint("r_clavicle", Vector3(0.0, 0.0, 6.0 * crouch), fast_blend)
			_set_proc_joint("l_shoulder", Vector3(-18.0 * crouch, 0.0, -34.0 * crouch - 16.0), fast_blend)
			_set_proc_joint("l_elbow", Vector3(36.0 * crouch + 24.0, 0.0, 0.0), fast_blend)
			_set_proc_joint("l_wrist", Vector3(-10.0, 14.0, -10.0), fast_blend)
			_set_proc_joint("r_shoulder", Vector3(-18.0 * crouch, 0.0, 34.0 * crouch + 16.0), fast_blend)
			_set_proc_joint("r_elbow", Vector3(36.0 * crouch + 24.0, 0.0, 0.0), fast_blend)
			_set_proc_joint("r_wrist", Vector3(-10.0, -14.0, 10.0), fast_blend)
			_set_proc_joint("scabbard_l", Vector3(-12.0, 8.0, -14.0 * crouch - 8.0), fast_blend)
			_set_proc_joint("scabbard_r", Vector3(-12.0, -8.0, 14.0 * crouch + 8.0), fast_blend)
			_set_proc_joint("l_hip", Vector3(44.0 * crouch, 0.0, -6.0), fast_blend)
			_set_proc_joint("l_knee", Vector3(-78.0 * crouch, 0.0, 0.0), fast_blend)
			_set_proc_joint("l_ankle", Vector3(34.0 * crouch, 0.0, 6.0), fast_blend)
			_set_proc_joint("l_toe", Vector3(14.0 * crouch, 0.0, 0.0), fast_blend)
			_set_proc_joint("r_hip", Vector3(44.0 * crouch, 0.0, 6.0), fast_blend)
			_set_proc_joint("r_knee", Vector3(-78.0 * crouch, 0.0, 0.0), fast_blend)
			_set_proc_joint("r_ankle", Vector3(34.0 * crouch, 0.0, -6.0), fast_blend)
			_set_proc_joint("r_toe", Vector3(14.0 * crouch, 0.0, 0.0), fast_blend)
			_set_proc_joint("cape_upper", Vector3(-28.0 - 20.0 * crouch - wave1 * 6.0, 0.0, 0.0), fast_blend)
			_set_proc_joint("cape_mid", Vector3(-18.0 - wave2 * 9.0, 0.0, 0.0), fast_blend)
			_set_proc_joint("cape_lower", Vector3(-12.0 - wave3 * 12.0, 0.0, 0.0), fast_blend)
		"DRAW_BLADES":
			# Bıçak ÇEKME (0..0.42 kına uzan, 0.42..1.0 çelik bıçakları çekip geniş açıya savur!)
			var prog: float = 0.5
			if _player.has_method("get_draw_progress"):
				prog = float(_player.call("get_draw_progress"))
			var reach: float = sin(clampf(prog / 0.52, 0.0, 1.0) * PI * 0.5) if prog < 0.52 else 1.0 - smoothstep(0.52, 0.92, prog)
			var flare_out: float = smoothstep(0.45, 0.95, prog)
			var sharp_blend: float = clampf(1.0 - exp(-26.0 * delta), 0.18, 1.0)
			_set_proc_joint("waist", Vector3(-7.0 * reach, 9.0 * sin(prog * TAU), 0.0), sharp_blend)
			_set_proc_joint("torso", Vector3(-9.0 * reach, -9.0 * sin(prog * TAU), 0.0), sharp_blend)
			_set_proc_joint("chest", Vector3(-6.0 * reach, -12.0 * sin(prog * TAU), 0.0), sharp_blend)
			_set_proc_joint("neck", Vector3(8.0 * reach, 0.0, 0.0), sharp_blend)
			_set_proc_joint("head", Vector3(8.0 * reach, 0.0, 0.0), sharp_blend)
			_set_proc_joint("hair_back", Vector3(-16.0 - wave1 * 5.0, 0.0, 0.0), sharp_blend)
			_set_proc_joint("l_clavicle", Vector3(0.0, 16.0 * reach, -10.0 * flare_out), sharp_blend)
			_set_proc_joint("r_clavicle", Vector3(0.0, -16.0 * reach, 10.0 * flare_out), sharp_blend)
			var arm_pitch: float = lerpf(-30.0 * reach, 26.0, flare_out)
			var arm_flare: float = lerpf(10.0, 50.0, flare_out)
			_set_proc_joint("l_shoulder", Vector3(arm_pitch, -16.0 * reach, -arm_flare), sharp_blend)
			_set_proc_joint("l_elbow", Vector3(72.0 * reach + 20.0, 0.0, 0.0), sharp_blend)
			_set_proc_joint("l_wrist", Vector3(-22.0 * flare_out, 28.0 * flare_out, -18.0 * flare_out), sharp_blend)
			_set_proc_joint("r_shoulder", Vector3(arm_pitch, 16.0 * reach, arm_flare), sharp_blend)
			_set_proc_joint("r_elbow", Vector3(72.0 * reach + 20.0, 0.0, 0.0), sharp_blend)
			_set_proc_joint("r_wrist", Vector3(-22.0 * flare_out, -28.0 * flare_out, 18.0 * flare_out), sharp_blend)
			_set_proc_joint("scabbard_l", Vector3(-14.0 - 12.0 * reach, 12.0, -14.0 * reach - 8.0), sharp_blend)
			_set_proc_joint("scabbard_r", Vector3(-14.0 - 12.0 * reach, -12.0, 14.0 * reach + 8.0), sharp_blend)
			_set_proc_joint("skirt_l", Vector3(-6.0, 0.0, -10.0 - 8.0 * reach), sharp_blend)
			_set_proc_joint("skirt_r", Vector3(-6.0, 0.0, 10.0 + 8.0 * reach), sharp_blend)
			_set_proc_joint("l_hip", Vector3(8.0, 0.0, -4.0), sharp_blend)
			_set_proc_joint("l_knee", Vector3(-16.0, 0.0, 0.0), sharp_blend)
			_set_proc_joint("l_ankle", Vector3(8.0, 0.0, 4.0), sharp_blend)
			_set_proc_joint("r_hip", Vector3(-6.0, 0.0, 4.0), sharp_blend)
			_set_proc_joint("r_knee", Vector3(-14.0, 0.0, 0.0), sharp_blend)
			_set_proc_joint("r_ankle", Vector3(12.0, 0.0, -4.0), sharp_blend)
			_set_proc_joint("cape_upper", Vector3(-22.0 - wave1 * 6.0, 0.0, 0.0), sharp_blend)
			_set_proc_joint("cape_mid", Vector3(-14.0 - wave2 * 8.0, 0.0, 0.0), sharp_blend)
			_set_proc_joint("cape_lower", Vector3(-8.0 - wave3 * 10.0, 0.0, 0.0), sharp_blend)
		"SHEATHE_BLADES":
			# Bıçak KINA KOYMA (0..0.55 kın ağzına sok, 0.55..1.0 kolları serbestçe indir)
			var sprog: float = 0.5
			if _player.has_method("get_draw_progress"):
				sprog = float(_player.call("get_draw_progress"))
			var tuck: float = sin(clampf(sprog / 0.62, 0.0, 1.0) * PI * 0.5) if sprog < 0.62 else 1.0 - smoothstep(0.62, 1.0, sprog)
			var relax: float = smoothstep(0.58, 1.0, sprog)
			var s_blend: float = clampf(1.0 - exp(-24.0 * delta), 0.16, 1.0)
			_set_proc_joint("waist", Vector3(-8.0 * tuck, -7.0 * sin(sprog * PI), 0.0), s_blend)
			_set_proc_joint("torso", Vector3(-7.0 * tuck, 7.0 * sin(sprog * PI), 0.0), s_blend)
			_set_proc_joint("chest", Vector3(-5.0 * tuck, 10.0 * sin(sprog * PI), 0.0), s_blend)
			_set_proc_joint("neck", Vector3(6.0 * tuck, 0.0, 0.0), s_blend)
			_set_proc_joint("head", Vector3(12.0 * tuck, 0.0, 0.0), s_blend)
			_set_proc_joint("hair_back", Vector3(-12.0 - wave1 * 4.0, 0.0, 0.0), s_blend)
			_set_proc_joint("l_clavicle", Vector3(0.0, 14.0 * tuck, -4.0 * (1.0 - relax)), s_blend)
			_set_proc_joint("r_clavicle", Vector3(0.0, -14.0 * tuck, 4.0 * (1.0 - relax)), s_blend)
			var s_arm_pitch: float = lerpf(16.0, -32.0, tuck) * (1.0 - relax) + (-6.0) * relax
			var s_arm_flare: float = lerpf(24.0, 9.0, tuck) * (1.0 - relax) + 13.0 * relax
			_set_proc_joint("l_shoulder", Vector3(s_arm_pitch, -14.0 * tuck, -s_arm_flare), s_blend)
			_set_proc_joint("l_elbow", Vector3(lerpf(32.0, 78.0, tuck) * (1.0 - relax) + 18.0 * relax, 0.0, 0.0), s_blend)
			_set_proc_joint("l_wrist", Vector3(10.0 * tuck, -8.0 * tuck, 0.0), s_blend)
			_set_proc_joint("r_shoulder", Vector3(s_arm_pitch, 14.0 * tuck, s_arm_flare), s_blend)
			_set_proc_joint("r_elbow", Vector3(lerpf(32.0, 78.0, tuck) * (1.0 - relax) + 18.0 * relax, 0.0, 0.0), s_blend)
			_set_proc_joint("r_wrist", Vector3(10.0 * tuck, 8.0 * tuck, 0.0), s_blend)
			_set_proc_joint("scabbard_l", Vector3(-14.0 - 12.0 * tuck, 12.0, -12.0 * tuck - 8.0), s_blend)
			_set_proc_joint("scabbard_r", Vector3(-14.0 - 12.0 * tuck, -12.0, 12.0 * tuck + 8.0), s_blend)
			_set_proc_joint("skirt_l", Vector3(-5.0, 0.0, -8.0 - 6.0 * tuck), s_blend)
			_set_proc_joint("skirt_r", Vector3(-5.0, 0.0, 8.0 + 6.0 * tuck), s_blend)
			_set_proc_joint("l_hip", Vector3(6.0, 0.0, -4.0), s_blend)
			_set_proc_joint("l_knee", Vector3(-12.0, 0.0, 0.0), s_blend)
			_set_proc_joint("l_ankle", Vector3(6.0, 0.0, 4.0), s_blend)
			_set_proc_joint("r_hip", Vector3(-4.0, 0.0, 4.0), s_blend)
			_set_proc_joint("r_knee", Vector3(-10.0, 0.0, 0.0), s_blend)
			_set_proc_joint("r_ankle", Vector3(10.0, 0.0, -4.0), s_blend)
			_set_proc_joint("cape_upper", Vector3(-14.0 - wave1 * 5.0, 0.0, 0.0), s_blend)
			_set_proc_joint("cape_mid", Vector3(-10.0 - wave2 * 6.0, 0.0, 0.0), s_blend)
			_set_proc_joint("cape_lower", Vector3(-6.0 - wave3 * 8.0, 0.0, 0.0), s_blend)
		"AIR_GLIDE":
			hip_y_target = _proc_hips_base_y + s * 0.025
			_set_proc_joint("waist", Vector3(-8.0, 0.0, c * 2.0), blend)
			_set_proc_joint("torso", Vector3(-14.0, 0.0, 0.0), blend)
			_set_proc_joint("chest", Vector3(-10.0, 0.0, c * 2.5), blend)
			_set_proc_joint("neck", Vector3(14.0, 0.0, 0.0), blend)
			_set_proc_joint("head", Vector3(16.0, 0.0, 0.0), blend)
			_set_proc_joint("hair_back", Vector3(-42.0 - wave1 * 10.0, 0.0, c * 5.0), blend)
			_set_proc_joint("skirt_l", Vector3(-24.0 - wave1 * 6.0, 0.0, -16.0), blend)
			_set_proc_joint("skirt_r", Vector3(-24.0 + wave1 * 6.0, 0.0, 16.0), blend)
			_set_proc_joint("l_clavicle", Vector3(0.0, 0.0, -8.0), blend)
			_set_proc_joint("r_clavicle", Vector3(0.0, 0.0, 8.0), blend)
			_set_proc_joint("l_shoulder", Vector3(-34.0, 0.0, -34.0), blend)
			_set_proc_joint("l_elbow", Vector3(26.0, 0.0, 0.0), blend)
			_set_proc_joint("l_wrist", Vector3(-16.0, 18.0, -10.0), blend)
			_set_proc_joint("r_shoulder", Vector3(-34.0, 0.0, 34.0), blend)
			_set_proc_joint("r_elbow", Vector3(26.0, 0.0, 0.0), blend)
			_set_proc_joint("r_wrist", Vector3(-16.0, -18.0, 10.0), blend)
			_set_proc_joint("scabbard_l", Vector3(-22.0, 8.0, -14.0), blend)
			_set_proc_joint("scabbard_r", Vector3(-22.0, -8.0, 14.0), blend)
			_set_proc_joint("l_hip", Vector3(-16.0 + s * 6.0, 0.0, -4.0), blend)
			_set_proc_joint("l_knee", Vector3(-46.0, 0.0, 0.0), blend)
			_set_proc_joint("l_ankle", Vector3(-28.0, 0.0, 0.0), blend)
			_set_proc_joint("l_toe", Vector3(-18.0, 0.0, 0.0), blend)
			_set_proc_joint("r_hip", Vector3(-28.0 - s * 6.0, 0.0, 4.0), blend)
			_set_proc_joint("r_knee", Vector3(-58.0, 0.0, 0.0), blend)
			_set_proc_joint("r_ankle", Vector3(-32.0, 0.0, 0.0), blend)
			_set_proc_joint("r_toe", Vector3(-18.0, 0.0, 0.0), blend)
			_set_proc_joint("cape_upper", Vector3(-54.0 - wave1 * 8.0, 0.0, c * 4.0), blend)
			_set_proc_joint("cape_mid", Vector3(-20.0 - wave2 * 12.0, 0.0, s * 6.0), blend)
			_set_proc_joint("cape_lower", Vector3(-10.0 - wave3 * 16.0, 0.0, wave2 * 8.0), blend)
		"GRAPPLE_PULL":
			hip_y_target = _proc_hips_base_y + s * 0.02
			_set_proc_joint("waist", Vector3(-12.0, 0.0, s * 2.0), blend)
			_set_proc_joint("torso", Vector3(-18.0, 0.0, 0.0), blend)
			_set_proc_joint("chest", Vector3(-12.0, 0.0, s * 2.5), blend)
			_set_proc_joint("neck", Vector3(18.0, 0.0, 0.0), blend)
			_set_proc_joint("head", Vector3(22.0, 0.0, 0.0), blend)
			_set_proc_joint("hair_back", Vector3(-56.0 - wave1 * 12.0, 0.0, s * 6.0), blend)
			_set_proc_joint("skirt_l", Vector3(-34.0 - wave1 * 7.0, 0.0, -20.0), blend)
			_set_proc_joint("skirt_r", Vector3(-34.0 + wave1 * 7.0, 0.0, 20.0), blend)
			_set_proc_joint("l_clavicle", Vector3(0.0, -10.0, -10.0), blend)
			_set_proc_joint("r_clavicle", Vector3(0.0, 10.0, 10.0), blend)
			_set_proc_joint("l_shoulder", Vector3(-42.0, 0.0, -48.0), blend)
			_set_proc_joint("l_elbow", Vector3(32.0, 0.0, 0.0), blend)
			_set_proc_joint("l_wrist", Vector3(-18.0, 20.0, -12.0), blend)
			_set_proc_joint("r_shoulder", Vector3(-42.0, 0.0, 48.0), blend)
			_set_proc_joint("r_elbow", Vector3(32.0, 0.0, 0.0), blend)
			_set_proc_joint("r_wrist", Vector3(-18.0, -20.0, 12.0), blend)
			_set_proc_joint("scabbard_l", Vector3(-28.0, 10.0, -18.0), blend)
			_set_proc_joint("scabbard_r", Vector3(-28.0, -10.0, 18.0), blend)
			_set_proc_joint("l_hip", Vector3(44.0, 0.0, -5.0), blend)
			_set_proc_joint("l_knee", Vector3(-76.0, 0.0, 0.0), blend)
			_set_proc_joint("l_ankle", Vector3(-32.0, 0.0, 0.0), blend)
			_set_proc_joint("l_toe", Vector3(-20.0, 0.0, 0.0), blend)
			_set_proc_joint("r_hip", Vector3(32.0, 0.0, 5.0), blend)
			_set_proc_joint("r_knee", Vector3(-64.0, 0.0, 0.0), blend)
			_set_proc_joint("r_ankle", Vector3(-28.0, 0.0, 0.0), blend)
			_set_proc_joint("r_toe", Vector3(-20.0, 0.0, 0.0), blend)
			_set_proc_joint("cape_upper", Vector3(-62.0 - wave1 * 9.0, 0.0, c * 5.0), blend)
			_set_proc_joint("cape_mid", Vector3(-22.0 - wave2 * 13.0, 0.0, s * 8.0), blend)
			_set_proc_joint("cape_lower", Vector3(-12.0 - wave3 * 18.0, 0.0, wave2 * 9.0), blend)
		"COMBO_1":
			# 1. Vuruş: Çapraz Çift Kesim (yukarı-dıştan içeri keskin X-kesimi)
			var c1p: float = float(_player.call("get_combo_progress")) if _player.has_method("get_combo_progress") else 0.5
			var c1_wind: float = 1.0 - smoothstep(0.0, 0.28, c1p)
			var c1_sw: float = smoothstep(0.20, 0.60, c1p)
			var c1_rec: float = smoothstep(0.76, 1.0, c1p)
			var c1_blend: float = clampf(1.0 - exp(-28.0 * delta), 0.22, 1.0)
			hip_y_target = _proc_hips_base_y - 0.08 * c1_sw
			_set_proc_joint("waist", Vector3(-16.0, -24.0 * c1_wind + 28.0 * c1_sw * (1.0 - c1_rec), -8.0 * c1_sw), c1_blend)
			_set_proc_joint("torso", Vector3(-14.0, -18.0 * c1_wind + 24.0 * c1_sw * (1.0 - c1_rec), -6.0 * c1_sw), c1_blend)
			_set_proc_joint("chest", Vector3(-10.0, -26.0 * c1_wind + 34.0 * c1_sw * (1.0 - c1_rec), 0.0), c1_blend)
			_set_proc_joint("neck", Vector3(14.0, 12.0 * c1_wind - 14.0 * c1_sw, 0.0), c1_blend)
			_set_proc_joint("head", Vector3(16.0, 14.0 * c1_wind - 16.0 * c1_sw, 0.0), c1_blend)
			_set_proc_joint("hair_back", Vector3(-36.0 - wave1 * 10.0, 0.0, c1_sw * 12.0), c1_blend)
			_set_proc_joint("l_shoulder", Vector3(lerpf(62.0, -28.0, c1_sw), lerpf(-42.0, 38.0, c1_sw), lerpf(-68.0, -18.0, c1_sw)), c1_blend)
			_set_proc_joint("l_elbow", Vector3(lerpf(22.0, 18.0, c1_sw), 0.0, 0.0), c1_blend)
			_set_proc_joint("l_wrist", Vector3(-14.0, lerpf(16.0, -28.0, c1_sw), -18.0), c1_blend)
			_set_proc_joint("r_shoulder", Vector3(lerpf(48.0, -18.0, c1_sw), lerpf(42.0, -40.0, c1_sw), lerpf(64.0, 14.0, c1_sw)), c1_blend)
			_set_proc_joint("r_elbow", Vector3(lerpf(28.0, 16.0, c1_sw), 0.0, 0.0), c1_blend)
			_set_proc_joint("r_wrist", Vector3(-14.0, lerpf(-16.0, 28.0, c1_sw), 18.0), c1_blend)
			_set_proc_joint("l_hip", Vector3(36.0, 0.0, -8.0), c1_blend)
			_set_proc_joint("l_knee", Vector3(-48.0, 0.0, 0.0), c1_blend)
			_set_proc_joint("r_hip", Vector3(-22.0, 0.0, 8.0), c1_blend)
			_set_proc_joint("r_knee", Vector3(-26.0, 0.0, 0.0), c1_blend)
			_set_proc_joint("cape_upper", Vector3(-52.0 - wave1 * 9.0, 0.0, -14.0 * c1_sw), c1_blend)
			_set_proc_joint("cape_mid", Vector3(-22.0 - wave2 * 12.0, 0.0, -10.0 * c1_sw), c1_blend)
			_set_proc_joint("cape_lower", Vector3(-14.0 - wave3 * 16.0, 0.0, -8.0 * c1_sw), c1_blend)
		"COMBO_2":
			# 2. Vuruş: Ters Yükselen Kesim (aşağı çömelip sıçrayarak ters yukarı kesme)
			var c2p: float = float(_player.call("get_combo_progress")) if _player.has_method("get_combo_progress") else 0.5
			var c2_sw: float = smoothstep(0.14, 0.62, c2p)
			var c2_blend: float = clampf(1.0 - exp(-28.0 * delta), 0.22, 1.0)
			hip_y_target = _proc_hips_base_y + lerpf(-0.14, 0.10, c2_sw)
			_set_proc_joint("waist", Vector3(lerpf(-20.0, 12.0, c2_sw), lerpf(32.0, -34.0, c2_sw), 0.0), c2_blend)
			_set_proc_joint("torso", Vector3(lerpf(-16.0, 10.0, c2_sw), lerpf(24.0, -28.0, c2_sw), 0.0), c2_blend)
			_set_proc_joint("chest", Vector3(lerpf(-12.0, 8.0, c2_sw), lerpf(28.0, -32.0, c2_sw), 0.0), c2_blend)
			_set_proc_joint("neck", Vector3(8.0, 0.0, 0.0), c2_blend)
			_set_proc_joint("head", Vector3(6.0, -12.0 * c2_sw, 0.0), c2_blend)
			_set_proc_joint("hair_back", Vector3(-44.0 - wave1 * 12.0, 0.0, 0.0), c2_blend)
			_set_proc_joint("l_shoulder", Vector3(lerpf(-42.0, 92.0, c2_sw), lerpf(22.0, -32.0, c2_sw), lerpf(-24.0, -76.0, c2_sw)), c2_blend)
			_set_proc_joint("l_elbow", Vector3(lerpf(42.0, 12.0, c2_sw), 0.0, 0.0), c2_blend)
			_set_proc_joint("l_wrist", Vector3(12.0, 22.0, -18.0), c2_blend)
			_set_proc_joint("r_shoulder", Vector3(lerpf(-38.0, 88.0, c2_sw), lerpf(-22.0, 32.0, c2_sw), lerpf(24.0, 76.0, c2_sw)), c2_blend)
			_set_proc_joint("r_elbow", Vector3(lerpf(40.0, 12.0, c2_sw), 0.0, 0.0), c2_blend)
			_set_proc_joint("r_wrist", Vector3(12.0, -22.0, 18.0), c2_blend)
			_set_proc_joint("l_hip", Vector3(lerpf(48.0, 16.0, c2_sw), 0.0, -6.0), c2_blend)
			_set_proc_joint("l_knee", Vector3(lerpf(-72.0, -24.0, c2_sw), 0.0, 0.0), c2_blend)
			_set_proc_joint("r_hip", Vector3(lerpf(36.0, -18.0, c2_sw), 0.0, 6.0), c2_blend)
			_set_proc_joint("r_knee", Vector3(lerpf(-60.0, -30.0, c2_sw), 0.0, 0.0), c2_blend)
			_set_proc_joint("cape_upper", Vector3(-62.0 - wave1 * 10.0, 0.0, 12.0 * c2_sw), c2_blend)
			_set_proc_joint("cape_mid", Vector3(-24.0 - wave2 * 14.0, 0.0, 8.0 * c2_sw), c2_blend)
			_set_proc_joint("cape_lower", Vector3(-14.0 - wave3 * 16.0, 0.0, 6.0 * c2_sw), c2_blend)
		"COMBO_3", "SPIN_SLASH":
			# 3. Vuruş: Levi Kasırga Bitirici (çift eksenli helisel kesme pozu!)
			_set_proc_joint("waist", Vector3(-10.0, 0.0, 0.0), blend)
			_set_proc_joint("torso", Vector3(-16.0, 0.0, 0.0), blend)
			_set_proc_joint("chest", Vector3(-10.0, 0.0, 0.0), blend)
			_set_proc_joint("neck", Vector3(12.0, 0.0, 0.0), blend)
			_set_proc_joint("head", Vector3(14.0, 0.0, 0.0), blend)
			_set_proc_joint("hair_back", Vector3(-62.0 - wave1 * 10.0, 0.0, 0.0), blend)
			_set_proc_joint("skirt_l", Vector3(-36.0, 0.0, -32.0), blend)
			_set_proc_joint("skirt_r", Vector3(-36.0, 0.0, 32.0), blend)
			_set_proc_joint("l_clavicle", Vector3(0.0, 0.0, -14.0), blend)
			_set_proc_joint("r_clavicle", Vector3(0.0, 0.0, 14.0), blend)
			_set_proc_joint("l_shoulder", Vector3(6.0, 0.0, -84.0), blend)
			_set_proc_joint("l_elbow", Vector3(10.0, 0.0, 0.0), blend)
			_set_proc_joint("l_wrist", Vector3(-18.0, 26.0, -14.0), blend)
			_set_proc_joint("r_shoulder", Vector3(6.0, 0.0, 84.0), blend)
			_set_proc_joint("r_elbow", Vector3(10.0, 0.0, 0.0), blend)
			_set_proc_joint("r_wrist", Vector3(-18.0, -26.0, 14.0), blend)
			_set_proc_joint("scabbard_l", Vector3(-32.0, 14.0, -24.0), blend)
			_set_proc_joint("scabbard_r", Vector3(-32.0, -14.0, 24.0), blend)
			_set_proc_joint("l_hip", Vector3(58.0, 0.0, -4.0), blend)
			_set_proc_joint("l_knee", Vector3(-86.0, 0.0, 0.0), blend)
			_set_proc_joint("l_ankle", Vector3(-30.0, 0.0, 0.0), blend)
			_set_proc_joint("l_toe", Vector3(-16.0, 0.0, 0.0), blend)
			_set_proc_joint("r_hip", Vector3(48.0, 0.0, 4.0), blend)
			_set_proc_joint("r_knee", Vector3(-78.0, 0.0, 0.0), blend)
			_set_proc_joint("r_ankle", Vector3(-28.0, 0.0, 0.0), blend)
			_set_proc_joint("r_toe", Vector3(-16.0, 0.0, 0.0), blend)
			_set_proc_joint("cape_upper", Vector3(-68.0 - wave1 * 8.0, 0.0, 0.0), blend)
			_set_proc_joint("cape_mid", Vector3(-22.0 - wave2 * 12.0, 0.0, 0.0), blend)
			_set_proc_joint("cape_lower", Vector3(-12.0 - wave3 * 16.0, 0.0, 0.0), blend)
		"BITE_HAND":
			# Eren dönüşüm öncesi elini ısırma pozu
			_set_proc_joint("waist", Vector3(-8.0, 6.0, 0.0), blend)
			_set_proc_joint("torso", Vector3(-10.0, -8.0, 0.0), blend)
			_set_proc_joint("chest", Vector3(-8.0, -10.0, 0.0), blend)
			_set_proc_joint("neck", Vector3(-12.0, 8.0, -6.0), blend)
			_set_proc_joint("head", Vector3(-16.0, 12.0, -8.0), blend)
			_set_proc_joint("r_shoulder", Vector3(68.0, -24.0, 16.0), blend)
			_set_proc_joint("r_elbow", Vector3(96.0, 0.0, 0.0), blend)
			_set_proc_joint("r_wrist", Vector3(18.0, -14.0, 10.0), blend)
			_set_proc_joint("l_shoulder", Vector3(14.0, 10.0, -22.0), blend)
			_set_proc_joint("l_elbow", Vector3(38.0, 0.0, 0.0), blend)
			_set_proc_joint("l_hip", Vector3(12.0, 0.0, -8.0), blend)
			_set_proc_joint("r_hip", Vector3(-10.0, 0.0, 8.0), blend)
			_set_proc_joint("cape_upper", Vector3(-26.0 - wave1 * 12.0, 0.0, c * 8.0), blend)
			_set_proc_joint("cape_mid", Vector3(-18.0 - wave2 * 14.0, 0.0, s * 10.0), blend)
			_set_proc_joint("cape_lower", Vector3(-14.0 - wave3 * 16.0, 0.0, 0.0), blend)

	if hips_node != null:
		hips_node.position.y = lerpf(hips_node.position.y, hip_y_target, blend)


func _build_blade_glints() -> void:
	var glint_mat := StandardMaterial3D.new()
	glint_mat.albedo_color = Color(0.92, 0.98, 1.0, 0.85)
	glint_mat.emission_enabled = true
	glint_mat.emission = Color(0.75, 0.94, 1.0)
	glint_mat.emission_energy_multiplier = 2.6
	glint_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	glint_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	glint_mat.cull_mode = BaseMaterial3D.CULL_DISABLED

	var mesh := SphereMesh.new()
	mesh.radius = 0.14
	mesh.height = 0.28
	mesh.material = glint_mat

	var lw: Node3D = _proc_rig_joints.get("l_wrist") as Node3D
	if lw != null and _blade_glint_l == null:
		_blade_glint_l = MeshInstance3D.new()
		_blade_glint_l.name = "BladeGlintL"
		_blade_glint_l.mesh = mesh
		_blade_glint_l.position = Vector3(0.0, -0.06, -0.25)
		_blade_glint_l.visible = false
		lw.add_child(_blade_glint_l)

	var rw: Node3D = _proc_rig_joints.get("r_wrist") as Node3D
	if rw != null and _blade_glint_r == null:
		_blade_glint_r = MeshInstance3D.new()
		_blade_glint_r.name = "BladeGlintR"
		_blade_glint_r.mesh = mesh
		_blade_glint_r.position = Vector3(0.0, -0.06, -0.25)
		_blade_glint_r.visible = false
		rw.add_child(_blade_glint_r)


func _sync_blade_visibility(delta: float) -> void:
	var drawn: bool = true
	var is_drawing: bool = false
	var prog: float = 0.0
	var target_drawn: bool = true
	if _player.has_method("are_blades_drawn"):
		drawn = bool(_player.call("are_blades_drawn"))
	if _player.has_method("get_draw_progress"):
		prog = float(_player.call("get_draw_progress"))
		is_drawing = prog > 0.001
	if _player.has_method("get_draw_target_state"):
		target_drawn = bool(_player.call("get_draw_target_state"))

	# Kılıç çekildiği anda bileklerde kısa çelik parlaması tetikle
	if drawn and not _prev_blades_drawn:
		_blade_glint_timer = 0.24
	_prev_blades_drawn = drawn

	if _blade_glint_timer > 0.0:
		_blade_glint_timer = maxf(0.0, _blade_glint_timer - delta)
		var g_scale: float = (_blade_glint_timer / 0.24) * 1.45
		for g: MeshInstance3D in [_blade_glint_l, _blade_glint_r]:
			if g != null:
				g.visible = true
				g.scale = Vector3(g_scale * 0.45, g_scale * 0.45, g_scale * 2.2)
	else:
		for g: MeshInstance3D in [_blade_glint_l, _blade_glint_r]:
			if g != null:
				g.visible = false

	# Kılıçların kından kayarak uzama/kısalma efekti
	var blade_ext: float = 1.0
	if is_drawing:
		if target_drawn:
			blade_ext = clampf((prog - 0.42) / 0.42, 0.05, 1.0)
		else:
			blade_ext = clampf((0.58 - prog) / 0.42, 0.05, 1.0)

	var l_blade: Node3D = _proc_rig_joints.get("l_blade") as Node3D
	var r_blade: Node3D = _proc_rig_joints.get("r_blade") as Node3D
	for b: Node3D in [l_blade, r_blade]:
		if b != null:
			b.visible = drawn
			b.scale = Vector3(1.0, 1.0, blade_ext)

	var hilt_l: Node3D = _proc_rig_joints.get("sheathed_hilt_l") as Node3D
	var hilt_r: Node3D = _proc_rig_joints.get("sheathed_hilt_r") as Node3D
	if hilt_l != null:
		hilt_l.visible = not drawn
	if hilt_r != null:
		hilt_r.visible = not drawn

	# Özel yüklenen el bıçakları (CustomGear) varsa onları da aç/kapa
	var gear_root: Node = _model_pivot.get_node_or_null("CustomGear")
	if gear_root != null:
		for child in gear_root.get_children():
			if child.has_meta("is_hand_blade") and child is Node3D:
				(child as Node3D).visible = drawn


func _find_node_of_type(root: Node, type_name: String) -> Node:
	var stack: Array[Node] = [root]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur.is_class(type_name):
			return cur
		for child in cur.get_children():
			stack.append(child)
	return null


func _map_custom_clips(ap: AnimationPlayer) -> void:
	var anim_list: PackedStringArray = ap.get_animation_list()
	if anim_list.is_empty():
		return
	for raw_name in anim_list:
		var lower: String = raw_name.to_lower()
		if lower == "reset" or lower == "t-pose" or lower == "tpose":
			continue
		if not _custom_clip_map.has("IDLE") and ("idle" in lower or "breath" in lower or "stand" in lower):
			_custom_clip_map["IDLE"] = raw_name
		elif not _custom_clip_map.has("RUN") and ("run" in lower or "sprint" in lower or "walk" in lower or "jog" in lower):
			_custom_clip_map["RUN"] = raw_name
		elif not _custom_clip_map.has("AIR_GLIDE") and ("glide" in lower or "fall" in lower or "air" in lower or "fly" in lower or "jump" in lower):
			_custom_clip_map["AIR_GLIDE"] = raw_name
		elif not _custom_clip_map.has("GRAPPLE_PULL") and ("grapple" in lower or "hook" in lower or "swing" in lower or "zip" in lower):
			_custom_clip_map["GRAPPLE_PULL"] = raw_name
		elif not _custom_clip_map.has("SPIN_SLASH") and ("slash" in lower or "attack" in lower or "spin" in lower or "sword" in lower):
			_custom_clip_map["SPIN_SLASH"] = raw_name


func _update_custom_embedded_animation(state_name: String, horiz_speed: float, total_speed: float) -> void:
	if _custom_anim_player == null or _custom_clip_map.is_empty():
		return
	var target_clip: String = str(_custom_clip_map.get(state_name, ""))
	if target_clip.is_empty():
		if state_name == "GRAPPLE_PULL":
			target_clip = str(_custom_clip_map.get("AIR_GLIDE", _custom_clip_map.get("RUN", "")))
		elif state_name == "AIR_GLIDE":
			target_clip = str(_custom_clip_map.get("IDLE", ""))
		else:
			target_clip = str(_custom_clip_map.get("IDLE", ""))
	if target_clip.is_empty():
		return

	if target_clip != _custom_last_clip:
		_custom_last_clip = target_clip
		_custom_anim_player.play(target_clip, 0.16)

	if state_name == "RUN":
		_custom_anim_player.speed_scale = clampf(horiz_speed / 9.5, 0.85, 1.9)
	elif state_name == "GRAPPLE_PULL":
		_custom_anim_player.speed_scale = clampf(total_speed / 22.0, 1.0, 2.0)
	else:
		_custom_anim_player.speed_scale = 1.0


func _bind_humanoid_bones(skel: Skeleton3D) -> void:
	_bone_indices.clear()
	_bone_rest_rots.clear()
	_has_hip_rest_pos = false

	var count: int = skel.get_bone_count()
	for i in range(count):
		var bname: String = skel.get_bone_name(i).to_lower()
		var clean: String = bname.replace("mixamorig:", "").replace("mixamorig_", "").replace("bip01_", "").replace("def-", "")
		var is_left: bool = ("left" in clean or clean.ends_with("_l") or clean.ends_with(".l") or clean.begins_with("l_"))
		var is_right: bool = ("right" in clean or clean.ends_with("_r") or clean.ends_with(".r") or clean.begins_with("r_"))

		var slot: String = ""
		if clean == "hips" or clean == "hip" or clean == "pelvis" or clean == "root_bone":
			slot = "hips"
		elif ("chest" in clean or "upperchest" in clean or "spine1" in clean or "spine2" in clean) and not _bone_indices.has("chest"):
			slot = "chest"
		elif ("spine" in clean or "torso" in clean) and not _bone_indices.has("spine"):
			slot = "spine"
		elif clean == "head" or ("head" in clean and not ("top" in clean) and not ("end" in clean)):
			slot = "head"
		elif is_left and ("upleg" in clean or "upperleg" in clean or "thigh" in clean):
			slot = "l_thigh"
		elif is_right and ("upleg" in clean or "upperleg" in clean or "thigh" in clean):
			slot = "r_thigh"
		elif is_left and ("leg" in clean or "calf" in clean or "shin" in clean or "lowerleg" in clean) and not ("up" in clean):
			slot = "l_shin"
		elif is_right and ("leg" in clean or "calf" in clean or "shin" in clean or "lowerleg" in clean) and not ("up" in clean):
			slot = "r_shin"
		elif is_left and ("upperarm" in clean or ("arm" in clean and not ("fore" in clean) and not ("lower" in clean))):
			slot = "l_arm"
		elif is_right and ("upperarm" in clean or ("arm" in clean and not ("fore" in clean) and not ("lower" in clean))):
			slot = "r_arm"
		elif is_left and ("forearm" in clean or "lowerarm" in clean):
			slot = "l_forearm"
		elif is_right and ("forearm" in clean or "lowerarm" in clean):
			slot = "r_forearm"

		if not slot.is_empty() and not _bone_indices.has(slot):
			_bone_indices[slot] = i
			_bone_rest_rots[slot] = skel.get_bone_pose_rotation(i)
			if slot == "hips":
				_bone_rest_hip_pos = skel.get_bone_pose_position(i)
				_has_hip_rest_pos = true


func _apply_bone_delta(slot: String, euler_deg: Vector3, blend: float) -> void:
	if _custom_skeleton == null or not _bone_indices.has(slot):
		return
	var idx: int = int(_bone_indices[slot])
	var rest_q: Quaternion = _bone_rest_rots[slot] as Quaternion
	var delta_q: Quaternion = Quaternion.from_euler(Vector3(
		deg_to_rad(euler_deg.x),
		deg_to_rad(euler_deg.y),
		deg_to_rad(euler_deg.z)
	))
	var target_q: Quaternion = (rest_q * delta_q).normalized()
	var current_q: Quaternion = _custom_skeleton.get_bone_pose_rotation(idx)
	_custom_skeleton.set_bone_pose_rotation(idx, current_q.slerp(target_q, blend))


func _update_custom_skeleton_procedural(state_name: String, horiz_speed: float, _total_speed: float, delta: float) -> void:
	if _custom_skeleton == null or _bone_indices.is_empty():
		return
	# Eğer gömülü bir AnimationPlayer o durum için gerçek klip oynatıyorsa kemikleri ezme
	if _custom_anim_player != null and _custom_clip_map.has(state_name) and _custom_anim_player.is_playing():
		return

	var blend: float = clampf(1.0 - exp(-12.0 * delta), 0.05, 1.0)
	var s: float = sin(_gait_phase)
	var c: float = cos(_gait_phase)
	var run_amp: float = clampf(horiz_speed / 10.5, 0.35, 1.25)

	match state_name:
		"IDLE":
			var breath: float = sin(_gait_phase)
			_apply_bone_delta("spine", Vector3(2.0 + breath * 1.4, 0.0, 0.0), blend)
			_apply_bone_delta("chest", Vector3(breath * 1.8, breath * 1.2, 0.0), blend)
			_apply_bone_delta("head", Vector3(-breath * 1.2, 0.0, 0.0), blend)
			_apply_bone_delta("l_arm", Vector3(6.0, 0.0, 6.0 + breath * 1.5), blend)
			_apply_bone_delta("r_arm", Vector3(6.0, 0.0, -6.0 - breath * 1.5), blend)
			_apply_bone_delta("l_forearm", Vector3(12.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_forearm", Vector3(12.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_thigh", Vector3(3.0, 0.0, 2.0), blend)
			_apply_bone_delta("r_thigh", Vector3(-3.0, 0.0, -2.0), blend)
			_apply_bone_delta("l_shin", Vector3(-3.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_shin", Vector3(-3.0, 0.0, 0.0), blend)
		"RUN":
			# Canlı Attack on Titan çevik koşu döngüsü
			_apply_bone_delta("spine", Vector3(14.0 * run_amp, -s * 8.0 * run_amp, 0.0), blend)
			_apply_bone_delta("chest", Vector3(8.0 * run_amp, -s * 10.0 * run_amp, c * 3.0), blend)
			_apply_bone_delta("head", Vector3(-16.0 * run_amp, s * 7.0, 0.0), blend)
			_apply_bone_delta("l_thigh", Vector3(-s * 44.0 * run_amp, 0.0, 0.0), blend)
			_apply_bone_delta("r_thigh", Vector3(s * 44.0 * run_amp, 0.0, 0.0), blend)
			_apply_bone_delta("l_shin", Vector3(-maxf(0.0, s) * 54.0 * run_amp - 6.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_shin", Vector3(-maxf(0.0, -s) * 54.0 * run_amp - 6.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_arm", Vector3(-22.0 + s * 32.0 * run_amp, 0.0, 8.0), blend)
			_apply_bone_delta("r_arm", Vector3(-22.0 - s * 32.0 * run_amp, 0.0, -8.0), blend)
			_apply_bone_delta("l_forearm", Vector3(22.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_forearm", Vector3(22.0, 0.0, 0.0), blend)
		"AIR_GLIDE":
			# İkonik süzülme pozu: kollar geride, bacaklar kademeli arkada
			_apply_bone_delta("spine", Vector3(18.0, 0.0, 0.0), blend)
			_apply_bone_delta("chest", Vector3(10.0, 0.0, s * 3.0), blend)
			_apply_bone_delta("head", Vector3(-22.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_arm", Vector3(-36.0 + s * 5.0, 0.0, 14.0), blend)
			_apply_bone_delta("r_arm", Vector3(-36.0 - s * 5.0, 0.0, -14.0), blend)
			_apply_bone_delta("l_forearm", Vector3(16.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_forearm", Vector3(16.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_thigh", Vector3(-22.0 + s * 4.0, 0.0, 4.0), blend)
			_apply_bone_delta("r_thigh", Vector3(-32.0 - s * 4.0, 0.0, -4.0), blend)
			_apply_bone_delta("l_shin", Vector3(-26.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_shin", Vector3(-36.0, 0.0, 0.0), blend)
		"GRAPPLE_PULL":
			# Patlayıcı kanca çekişi: dizler çekili, gövde öne yatık
			_apply_bone_delta("spine", Vector3(28.0, 0.0, 0.0), blend)
			_apply_bone_delta("chest", Vector3(14.0, 0.0, s * 2.5), blend)
			_apply_bone_delta("head", Vector3(-32.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_arm", Vector3(-48.0, 0.0, 18.0), blend)
			_apply_bone_delta("r_arm", Vector3(-48.0, 0.0, -18.0), blend)
			_apply_bone_delta("l_forearm", Vector3(22.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_forearm", Vector3(22.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_thigh", Vector3(36.0, 0.0, 5.0), blend)
			_apply_bone_delta("r_thigh", Vector3(24.0, 0.0, -5.0), blend)
			_apply_bone_delta("l_shin", Vector3(-62.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_shin", Vector3(-48.0, 0.0, 0.0), blend)
		"SPIN_SLASH":
			# Levi tarzı çift eksenli helisel kesme pozu
			_apply_bone_delta("spine", Vector3(24.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_arm", Vector3(12.0, 0.0, 28.0), blend)
			_apply_bone_delta("r_arm", Vector3(12.0, 0.0, -28.0), blend)
			_apply_bone_delta("l_thigh", Vector3(48.0, 0.0, 4.0), blend)
			_apply_bone_delta("r_thigh", Vector3(38.0, 0.0, -4.0), blend)
			_apply_bone_delta("l_shin", Vector3(-72.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_shin", Vector3(-64.0, 0.0, 0.0), blend)

	if _has_hip_rest_pos and _bone_indices.has("hips"):
		var h_idx: int = int(_bone_indices["hips"])
		var hip_bob: float = absf(s) * 0.05 * run_amp if state_name == "RUN" else (sin(_gait_phase) * 0.012 if state_name == "IDLE" else 0.0)
		var target_hp: Vector3 = _bone_rest_hip_pos + Vector3(0.0, hip_bob, 0.0)
		_custom_skeleton.set_bone_pose_position(h_idx, _custom_skeleton.get_bone_pose_position(h_idx).lerp(target_hp, blend))


func _update_state_machine(state_name: String, vel: Vector3) -> void:
	if _playback != null and state_name != _last_state:
		_last_state = state_name
		_playback.travel(state_name)

	if _anim_player != null:
		var horiz_speed: float = Vector2(vel.x, vel.z).length()
		var total_speed: float = vel.length()
		match state_name:
			"RUN":
				_anim_player.speed_scale = clampf(horiz_speed / 9.5, 0.9, 1.95)
			"AIR_GLIDE":
				_anim_player.speed_scale = clampf(total_speed / 18.0, 0.85, 1.75)
			"GRAPPLE_PULL":
				_anim_player.speed_scale = clampf(total_speed / 22.0, 1.0, 2.0)
			"SPIN_SLASH":
				_anim_player.speed_scale = 1.15
			_:
				_anim_player.speed_scale = 1.0


func _update_procedural_body_motion(state_name: String, vel: Vector3, delta: float) -> void:
	var local_vel: Vector3 = _player.global_transform.basis.inverse() * vel
	var forward_speed: float = -local_vel.z
	var lateral_speed: float = local_vel.x
	var vertical_speed: float = local_vel.y
	var horiz_speed: float = Vector2(vel.x, vel.z).length()
	var total_speed: float = vel.length()

	var target_pitch: float = 0.0
	var target_roll: float = 0.0
	var target_yaw: float = 0.0
	var target_bob_y: float = 0.0
	var target_sway_x: float = 0.0

	var s: float = sin(_gait_phase)
	var c: float = cos(_gait_phase)

	match state_name:
		"IDLE":
			target_pitch = deg_to_rad(sin(_gait_phase) * 1.4)
			target_roll = deg_to_rad(c * 1.0)
			target_bob_y = sin(_gait_phase) * 0.014
			_spin_roll_angle = 0.0
			_spin_yaw_angle = 0.0
		"RUN":
			# Tüm karakterler için (statik mesh dahil!) gerçek adım zıplaması, omuz dönüşü ve yatış
			var run_factor: float = clampf(horiz_speed / 10.0, 0.4, 1.25)
			target_pitch = deg_to_rad(-clampf(forward_speed * 1.05, 4.0, 16.0) + absf(s) * 2.5)
			target_roll = deg_to_rad(clampf(-lateral_speed * 1.25, -16.0, 16.0) + s * 4.2 * run_factor)
			target_yaw = deg_to_rad(s * 6.5 * run_factor)
			target_bob_y = absf(s) * 0.095 * run_factor
			target_sway_x = c * 0.032 * run_factor
			_spin_roll_angle = 0.0
			_spin_yaw_angle = 0.0
		"JUMP":
			target_pitch = deg_to_rad(-12.0)
			target_bob_y = 0.04
			_spin_roll_angle = 0.0
			_spin_yaw_angle = 0.0
		"LAND":
			target_pitch = deg_to_rad(-8.0)
			target_bob_y = -0.05
			_spin_roll_angle = 0.0
			_spin_yaw_angle = 0.0
		"DRAW_BLADES", "SHEATHE_BLADES":
			target_pitch = deg_to_rad(-6.0)
			_spin_roll_angle = 0.0
			_spin_yaw_angle = 0.0
		"AIR_GLIDE":
			target_pitch = deg_to_rad(clampf(vertical_speed * 1.05 - forward_speed * 0.55, -max_air_pitch_deg, 24.0))
			target_roll = deg_to_rad(clampf(-lateral_speed * 1.55, -max_bank_roll_deg, max_bank_roll_deg) + s * 2.0)
			target_bob_y = s * 0.035
			_spin_roll_angle = 0.0
			_spin_yaw_angle = 0.0
		"GRAPPLE_PULL":
			var pull_tuck: float = clampf(total_speed * 0.98, 16.0, max_air_pitch_deg + 8.0)
			target_pitch = deg_to_rad(-pull_tuck + s * 1.6)
			target_roll = deg_to_rad(clampf(-lateral_speed * 1.85, -max_bank_roll_deg - 8.0, max_bank_roll_deg + 8.0))
			target_bob_y = s * 0.028
			_spin_roll_angle = 0.0
			_spin_yaw_angle = 0.0
		"COMBO_1":
			target_pitch = deg_to_rad(-16.0)
			target_roll = deg_to_rad(-12.0)
			_spin_roll_angle = 0.0
			_spin_yaw_angle = 0.0
		"COMBO_2":
			target_pitch = deg_to_rad(-22.0)
			target_roll = deg_to_rad(14.0)
			_spin_roll_angle = 0.0
			_spin_yaw_angle = 0.0
		"COMBO_3", "SPIN_SLASH":
			# Levi tarzı gaz/tork kontrollü çift eksenli helisel kesme dönüşü
			var k_ang: float = float(_player.get("kasirga_angular_speed_deg")) if _player.get("kasirga_angular_speed_deg") != null else 0.0
			var k_torque: float = float(_player.get("kasirga_torque")) if _player.get("kasirga_torque") != null else 0.0
			var eff_roll_speed: float = k_ang if k_ang > 10.0 else spin_slash_roll_speed_deg
			target_pitch = deg_to_rad(lerpf(-28.0, -40.0, k_torque))
			_spin_roll_angle += deg_to_rad(eff_roll_speed) * delta
			_spin_yaw_angle += deg_to_rad(eff_roll_speed * (0.65 + k_torque * 0.25)) * delta
			target_roll = _spin_roll_angle
			target_yaw = _spin_yaw_angle

	var smooth: float = 1.0 - exp(-tilt_smoothing * delta)
	_current_pitch = lerp_angle(_current_pitch, target_pitch, smooth)
	_current_bob_y = lerpf(_current_bob_y, target_bob_y, smooth)
	_current_sway_x = lerpf(_current_sway_x, target_sway_x, smooth)

	var k_phase_now: String = str(_player.call("get_kasirga_phase")) if _player.has_method("get_kasirga_phase") else "IDLE"
	if state_name == "SPIN_SLASH" or state_name == "COMBO_3":
		_current_roll = _spin_roll_angle
		_current_stride_yaw = target_yaw
	elif k_phase_now == "DECAY":
		var k_inertia: float = float(_player.get("kasirga_inertia_deg")) if _player.get("kasirga_inertia_deg") != null else 0.0
		_spin_roll_angle += deg_to_rad(k_inertia) * delta
		_current_roll = _spin_roll_angle
		_current_stride_yaw = lerp_angle(_current_stride_yaw, target_yaw, smooth)
	else:
		_current_roll = lerp_angle(_current_roll, target_roll, smooth)
		_current_stride_yaw = lerp_angle(_current_stride_yaw, target_yaw, smooth)

	_model_pivot.position.x = _current_sway_x
	_model_pivot.position.y = _current_bob_y
	_model_pivot.rotation.x = _current_pitch
	_model_pivot.rotation.y = _current_stride_yaw
	_model_pivot.rotation.z = _current_roll


func _update_layered_spine_and_follow_through(state_name: String, vel: Vector3, delta: float) -> void:
	if _proc_rig_joints.is_empty():
		return
	var k_torque: float = float(_player.get("kasirga_torque")) if _player.get("kasirga_torque") != null else 0.0
	var local_vel: Vector3 = _player.global_transform.basis.inverse() * vel
	var lat: float = clampf(local_vel.x, -22.0, 22.0)

	# Üst/alt vücut ayrımını koruyan omurga burulması + halat yönüne eğilim (IK tilt)
	var target_twist: float = -lat * 0.95 + (sin(_flutter_time * 1.9) * 10.0 * k_torque)
	if state_name == "GRAPPLE_PULL":
		var l_on: bool = bool(_player.get("left_hook_active"))
		var r_on: bool = bool(_player.get("right_hook_active"))
		if l_on and not r_on:
			target_twist += 18.0
		elif r_on and not l_on:
			target_twist -= 18.0
	_spine_twist_deg = lerpf(_spine_twist_deg, target_twist, clampf(1.0 - exp(-12.0 * delta), 0.08, 1.0))

	var waist: Node3D = _proc_rig_joints.get("waist") as Node3D
	var chest: Node3D = _proc_rig_joints.get("chest") as Node3D
	if waist != null:
		waist.rotation.y = lerp_angle(waist.rotation.y, deg_to_rad(_spine_twist_deg * 0.45), 0.25)
	if chest != null:
		chest.rotation.y = lerp_angle(chest.rotation.y, deg_to_rad(_spine_twist_deg * 0.65), 0.28)

	# Pelerin & saç follow-through artışı (hız ve Kasırga torku ile)
	var boost_amp: float = 1.0 + k_torque * 1.15
	var cape_mid: Node3D = _proc_rig_joints.get("cape_mid") as Node3D
	var cape_low: Node3D = _proc_rig_joints.get("cape_lower") as Node3D
	var hair_b: Node3D = _proc_rig_joints.get("hair_back") as Node3D
	if cape_mid != null:
		cape_mid.rotation.z += sin(_flutter_time * 2.1) * deg_to_rad(5.0 * boost_amp) * delta * 8.0
	if cape_low != null:
		cape_low.rotation.z += cos(_flutter_time * 2.8) * deg_to_rad(7.5 * boost_amp) * delta * 8.0
	if hair_b != null:
		hair_b.rotation.x = lerp_angle(hair_b.rotation.x, hair_b.rotation.x - deg_to_rad(10.0 * k_torque), 0.22)


func _update_cloak_flutter(state_name: String, total_speed: float, delta: float) -> void:
	if _cloak_node == null or not _cloak_node.is_visible_in_tree():
		return
	var k_torque: float = float(_player.get("kasirga_torque")) if _player.get("kasirga_torque") != null else 0.0
	var freq: float = 2.4 + clampf(total_speed * 0.55 + k_torque * 10.0, 0.0, 28.0)
	_flutter_time += delta * freq
	var base_lift: float = -10.0
	if state_name == "RUN":
		base_lift = -42.0
	elif state_name == "JUMP":
		base_lift = -34.0
	elif state_name == "AIR_GLIDE":
		base_lift = -66.0
	elif state_name == "GRAPPLE_PULL" or state_name == "SPIN_SLASH" or state_name == "COMBO_3":
		base_lift = -80.0 - k_torque * 8.0
	elif state_name == "COMBO_1" or state_name == "COMBO_2":
		base_lift = -64.0
	var amp: float = clampf(4.0 + total_speed * 0.28 + k_torque * 8.0, 4.0, 20.0)
	_cloak_node.rotation_degrees.x = base_lift - sin(_flutter_time) * amp
	_cloak_node.rotation_degrees.z = cos(_flutter_time * 0.7) * (amp * 0.45)


func _build_slash_ring() -> void:
	_slash_ring = MeshInstance3D.new()
	_slash_ring.name = "SpinSlashTrail"
	var torus := TorusMesh.new()
	torus.inner_radius = 1.45
	torus.outer_radius = 2.05
	torus.rings = 24
	torus.ring_segments = 6
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.86, 0.96, 1.0, 0.52)
	mat.emission_enabled = true
	mat.emission = Color(0.55, 0.90, 0.80)
	mat.emission_energy_multiplier = 1.4
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	torus.material = mat
	_slash_ring.mesh = torus
	_slash_ring.position = Vector3(0.0, 0.95, 0.0)
	_slash_ring.visible = false
	_model_pivot.add_child(_slash_ring)

	# Çift sarmal HDR emissive + Fresnel bıçak izi (Overdrive için)
	_slash_helix_a = _make_helix_ribbon("SlashHelixA", Color(0.45, 0.98, 0.85, 0.75), 1.55, 2.25)
	_slash_helix_b = _make_helix_ribbon("SlashHelixB", Color(0.92, 0.98, 1.0, 0.65), 1.75, 2.55)
	_slash_helix_b.rotation_degrees = Vector3(28.0, 0.0, 38.0)

	# Overdrive hava basıncı / şok halkası
	_shock_ring = MeshInstance3D.new()
	_shock_ring.name = "OverdriveShockRing"
	var shock_torus := TorusMesh.new()
	shock_torus.inner_radius = 1.65
	shock_torus.outer_radius = 1.88
	shock_torus.rings = 28
	shock_torus.ring_segments = 6
	var shock_mat := StandardMaterial3D.new()
	shock_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	shock_mat.albedo_color = Color(0.82, 0.99, 0.96, 0.78)
	shock_mat.emission_enabled = true
	shock_mat.emission = Color(0.55, 1.0, 0.90)
	shock_mat.emission_energy_multiplier = 2.6
	shock_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	shock_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	shock_torus.material = shock_mat
	_shock_ring.mesh = shock_torus
	_shock_ring.position = Vector3(0.0, 0.95, 0.0)
	_shock_ring.visible = false
	_model_pivot.add_child(_shock_ring)


func _make_helix_ribbon(node_name: String, col: Color, inner_r: float, outer_r: float) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.name = node_name
	var torus := TorusMesh.new()
	torus.inner_radius = inner_r
	torus.outer_radius = outer_r
	torus.rings = 28
	torus.ring_segments = 4
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = col
	mat.emission_enabled = true
	mat.emission = Color(col.r, col.g, col.b)
	mat.emission_energy_multiplier = 2.2
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	torus.material = mat
	mi.mesh = torus
	mi.position = Vector3(0.0, 0.95, 0.0)
	mi.visible = false
	_model_pivot.add_child(mi)
	return mi


func _update_slash_ring(state_name: String, delta: float) -> void:
	if _slash_ring == null:
		return
	var k_torque: float = float(_player.get("kasirga_torque")) if _player.get("kasirga_torque") != null else 0.0
	var k_phase: String = str(_player.call("get_kasirga_phase")) if _player.has_method("get_kasirga_phase") else "IDLE"
	var k_pulse: bool = bool(_player.get("kasirga_shock_pulse")) if _player.get("kasirga_shock_pulse") != null else false

	var active_slash: bool = (state_name == "SPIN_SLASH" or state_name == "COMBO_1" or state_name == "COMBO_2" or state_name == "COMBO_3" or k_torque > 0.08)
	_slash_ring.visible = active_slash
	if active_slash:
		var thickness_scale: float = 1.0 + k_torque * 0.65
		if state_name == "COMBO_1":
			_slash_ring.rotation_degrees.x = 38.0
			_slash_ring.rotation_degrees.z = -34.0
			_slash_ring.scale = Vector3.ONE * 0.92
		elif state_name == "COMBO_2":
			_slash_ring.rotation_degrees.x = -52.0
			_slash_ring.rotation_degrees.z = 26.0
			_slash_ring.scale = Vector3.ONE * 1.04
		else:
			_slash_ring.rotation_degrees.x = sin(_flutter_time * 0.5) * 14.0 * k_torque
			_slash_ring.rotation_degrees.z = cos(_flutter_time * 0.4) * 10.0 * k_torque
			_slash_ring.scale = Vector3(1.18 * thickness_scale, 1.0 + k_torque * 0.85, 1.18 * thickness_scale)
		_slash_ring.rotate_y(delta * (20.0 + k_torque * 24.0))

	if _slash_helix_a != null and _slash_helix_b != null:
		var show_helix: bool = (k_phase == "ACCEL" or k_phase == "OVERDRIVE" or k_torque > 0.32)
		_slash_helix_a.visible = show_helix
		_slash_helix_b.visible = (k_phase == "OVERDRIVE" or k_torque > 0.72)
		if show_helix:
			_slash_helix_a.scale = Vector3.ONE * (0.95 + k_torque * 0.62)
			_slash_helix_a.rotate_y(delta * (26.0 + k_torque * 26.0))
			_slash_helix_a.rotation_degrees.x = 24.0 + sin(_flutter_time) * 18.0
		if _slash_helix_b.visible:
			_slash_helix_b.scale = Vector3.ONE * (1.08 + k_torque * 0.75)
			_slash_helix_b.rotate_y(-delta * (34.0 + k_torque * 22.0))

	if k_pulse:
		_shock_ring_timer = 0.42
	if _shock_ring != null:
		if _shock_ring_timer > 0.0:
			_shock_ring_timer = maxf(0.0, _shock_ring_timer - delta)
			var u: float = 1.0 - (_shock_ring_timer / 0.42)
			_shock_ring.visible = true
			_shock_ring.scale = Vector3.ONE * lerpf(0.65, 3.2, u)
			var s_mat: StandardMaterial3D = _shock_ring.mesh.surface_get_material(0) as StandardMaterial3D
			if s_mat != null:
				s_mat.albedo_color.a = (1.0 - u) * 0.85
		else:
			_shock_ring.visible = false


func _setup_state_machine() -> void:
	root_node = NodePath("..")
	anim_player = NodePath("../AnimationPlayer")
	var sm := AnimationNodeStateMachine.new()
	var states: Array[String] = ["IDLE", "RUN", "JUMP", "LAND", "AIR_GLIDE", "GRAPPLE_PULL", "DRAW_BLADES", "SHEATHE_BLADES", "COMBO_1", "COMBO_2", "COMBO_3", "SPIN_SLASH", "BITE_HAND"]

	for i in range(states.size()):
		var node := AnimationNodeAnimation.new()
		node.animation = states[i]
		sm.add_node(states[i], node, Vector2(float(i) * 155.0, 80.0))

	for from_state: String in states:
		for to_state: String in states:
			if from_state == to_state:
				continue
			var transition := AnimationNodeStateMachineTransition.new()
			transition.xfade_time = 0.06 if (to_state == "SPIN_SLASH" or to_state == "COMBO_1" or to_state == "COMBO_2" or to_state == "COMBO_3" or to_state == "DRAW_BLADES" or to_state == "SHEATHE_BLADES" or to_state == "LAND") else 0.14
			transition.switch_mode = AnimationNodeStateMachineTransition.SWITCH_MODE_IMMEDIATE
			sm.add_transition(from_state, to_state, transition)

	tree_root = sm


func _build_placeholder_animations() -> void:
	var rig: Node = _model_pivot.get_node_or_null("PlaceholderRig")
	if rig == null:
		return

	var library := AnimationLibrary.new()
	library.add_animation("IDLE", _make_idle_anim())
	library.add_animation("RUN", _make_run_anim())
	library.add_animation("JUMP", _make_air_glide_anim())
	library.add_animation("LAND", _make_idle_anim())
	library.add_animation("AIR_GLIDE", _make_air_glide_anim())
	library.add_animation("GRAPPLE_PULL", _make_grapple_pull_anim())
	library.add_animation("DRAW_BLADES", _make_idle_anim())
	library.add_animation("SHEATHE_BLADES", _make_idle_anim())
	library.add_animation("COMBO_1", _make_spin_slash_anim())
	library.add_animation("COMBO_2", _make_spin_slash_anim())
	library.add_animation("COMBO_3", _make_spin_slash_anim())
	library.add_animation("SPIN_SLASH", _make_spin_slash_anim())
	library.add_animation("BITE_HAND", _make_idle_anim())

	if _anim_player.has_animation_library(""):
		_anim_player.remove_animation_library("")
	_anim_player.add_animation_library("", library)


func _add_rot_track(anim: Animation, node_path: String, times: Array[float], eulers_deg: Array[Vector3]) -> void:
	var track: int = anim.add_track(Animation.TYPE_VALUE)
	anim.track_set_path(track, NodePath(node_path + ":rotation_degrees"))
	anim.track_set_interpolation_type(track, Animation.INTERPOLATION_CUBIC)
	for i in range(times.size()):
		anim.track_insert_key(track, times[i], eulers_deg[i])


func _make_idle_anim() -> Animation:
	var a := Animation.new()
	a.length = 2.0
	a.loop_mode = Animation.LOOP_LINEAR
	var base: String = "ModelPivot/PlaceholderRig"
	_add_rot_track(a, base + "/Torso", [0.0, 1.0, 2.0], [Vector3(-4, 0, 0), Vector3(-1, 0, 0), Vector3(-4, 0, 0)])
	_add_rot_track(a, base + "/LeftArm", [0.0, 1.0, 2.0], [Vector3(18, -14, 18), Vector3(24, -14, 22), Vector3(18, -14, 18)])
	_add_rot_track(a, base + "/RightArm", [0.0, 1.0, 2.0], [Vector3(18, 14, -18), Vector3(24, 14, -22), Vector3(18, 14, -18)])
	_add_rot_track(a, base + "/LeftLeg", [0.0, 2.0], [Vector3(8, 0, 5), Vector3(8, 0, 5)])
	_add_rot_track(a, base + "/RightLeg", [0.0, 2.0], [Vector3(-6, 0, -5), Vector3(-6, 0, -5)])
	return a


func _make_run_anim() -> Animation:
	var a := Animation.new()
	a.length = 0.56
	a.loop_mode = Animation.LOOP_LINEAR
	var base: String = "ModelPivot/PlaceholderRig"
	_add_rot_track(a, base + "/Torso", [0.0, 0.14, 0.28, 0.42, 0.56], [Vector3(-18, -6, 0), Vector3(-22, 0, 0), Vector3(-18, 6, 0), Vector3(-22, 0, 0), Vector3(-18, -6, 0)])
	_add_rot_track(a, base + "/LeftLeg", [0.0, 0.28, 0.56], [Vector3(46, 0, 0), Vector3(-44, 0, 0), Vector3(46, 0, 0)])
	_add_rot_track(a, base + "/RightLeg", [0.0, 0.28, 0.56], [Vector3(-44, 0, 0), Vector3(46, 0, 0), Vector3(-44, 0, 0)])
	_add_rot_track(a, base + "/LeftArm", [0.0, 0.28, 0.56], [Vector3(38, 10, 24), Vector3(52, 10, 28), Vector3(38, 10, 24)])
	_add_rot_track(a, base + "/RightArm", [0.0, 0.28, 0.56], [Vector3(52, -10, -28), Vector3(38, -10, -24), Vector3(52, -10, -28)])
	return a


func _make_air_glide_anim() -> Animation:
	var a := Animation.new()
	a.length = 0.72
	a.loop_mode = Animation.LOOP_LINEAR
	var base: String = "ModelPivot/PlaceholderRig"
	_add_rot_track(a, base + "/Torso", [0.0, 0.36, 0.72], [Vector3(-24, 0, 0), Vector3(-28, 0, 0), Vector3(-24, 0, 0)])
	_add_rot_track(a, base + "/LeftArm", [0.0, 0.36, 0.72], [Vector3(42, 22, 48), Vector3(48, 22, 54), Vector3(42, 22, 48)])
	_add_rot_track(a, base + "/RightArm", [0.0, 0.36, 0.72], [Vector3(42, -22, -48), Vector3(48, -22, -54), Vector3(42, -22, -48)])
	_add_rot_track(a, base + "/LeftLeg", [0.0, 0.36, 0.72], [Vector3(28, 0, 7), Vector3(36, 0, 7), Vector3(28, 0, 7)])
	_add_rot_track(a, base + "/RightLeg", [0.0, 0.36, 0.72], [Vector3(44, 0, -7), Vector3(34, 0, -7), Vector3(44, 0, -7)])
	return a


func _make_grapple_pull_anim() -> Animation:
	var a := Animation.new()
	a.length = 0.40
	a.loop_mode = Animation.LOOP_LINEAR
	var base: String = "ModelPivot/PlaceholderRig"
	_add_rot_track(a, base + "/Torso", [0.0, 0.2, 0.4], [Vector3(-42, 0, 0), Vector3(-46, 0, 0), Vector3(-42, 0, 0)])
	_add_rot_track(a, base + "/LeftArm", [0.0, 0.2, 0.4], [Vector3(56, 20, 62), Vector3(62, 20, 68), Vector3(56, 20, 62)])
	_add_rot_track(a, base + "/RightArm", [0.0, 0.2, 0.4], [Vector3(56, -20, -62), Vector3(62, -20, -68), Vector3(56, -20, -62)])
	_add_rot_track(a, base + "/LeftLeg", [0.0, 0.2, 0.4], [Vector3(-34, 0, 6), Vector3(-44, 0, 6), Vector3(-34, 0, 6)])
	_add_rot_track(a, base + "/RightLeg", [0.0, 0.2, 0.4], [Vector3(-22, 0, -6), Vector3(-32, 0, -6), Vector3(-22, 0, -6)])
	return a


func _make_spin_slash_anim() -> Animation:
	var a := Animation.new()
	a.length = 0.48
	a.loop_mode = Animation.LOOP_NONE
	var base: String = "ModelPivot/PlaceholderRig"
	_add_rot_track(a, base + "/Torso", [0.0, 0.24, 0.48], [Vector3(-32, 0, 0), Vector3(-38, 360, 0), Vector3(-32, 720, 0)])
	_add_rot_track(a, base + "/LeftArm", [0.0, 0.24, 0.48], [Vector3(-12, 0, 92), Vector3(-24, 18, 108), Vector3(-12, 0, 92)])
	_add_rot_track(a, base + "/RightArm", [0.0, 0.24, 0.48], [Vector3(-12, 0, -92), Vector3(-24, -18, -108), Vector3(-12, 0, -92)])
	_add_rot_track(a, base + "/LeftLeg", [0.0, 0.48], [Vector3(-52, 0, 6), Vector3(-52, 0, 6)])
	_add_rot_track(a, base + "/RightLeg", [0.0, 0.48], [Vector3(-42, 0, -6), Vector3(-42, 0, -6)])
	return a
