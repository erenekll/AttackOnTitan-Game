extends CharacterBody3D
## 3 varyantlı ve gerçek metre boylu Titan kontrolcüsü (Godot 4.8):
## - HEAVY_15M  : Ağır Hantal Dev Titan (15.0 m)
## - PURE_15M   : Saf Akılsız Titan (15.0 m)
## - FAST_SMALL : Küçük Hızlı Anormal Titan (5.0 - 7.0 m)
##
## Özel .glb/.fbx/.obj modelleri:
## 1) AABB üzerinden hedef boyuna ölçeklenir ve yere oturtulur
## 2) TITAN_MODEL_FACING_OFFSET_DEG (180°) ile yüzü oyuncuya (-Z), ensesi NapeHitbox'a (+Z) çevrilir
## 3) Gömülü AnimationPlayer + Skeleton3D prosedürel kemik animasyonu + tüm gövde yürüme salınımı ile canlanır

enum TitanVariant {
	HEAVY_15M,
	PURE_15M,
	FAST_SMALL,
}

@export var variant: TitanVariant = TitanVariant.PURE_15M
@export var target_height_m: float = 15.0
@export var turn_speed: float = 0.85
@export var move_speed: float = 3.4
@export var awareness_range: float = 120.0
@export var respawn_delay: float = 10.0

@onready var visuals: Node3D = $Visuals
@onready var body_collision: CollisionShape3D = $BodyCollision
@onready var nape_hitbox: Area3D = $NapeHitbox
@onready var defeat_particles: CPUParticles3D = $DefeatParticles

const CUSTOM_ASSETS := preload("res://scripts/custom_asset_config.gd")
const TITAN_MATERIALS := preload("res://scripts/titan_materials.gd")
const RIG_BUILDER := preload("res://scripts/procedural_rig_builder.gd")

const BASE_PLACEHOLDER_HEIGHT: float = 14.6

var is_defeated: bool = false
var height_meters: float = 15.0
var _player: Node3D
var _bob_time: float = 0.0
var _respawn_timer: float = 0.0
var _left_arm: Node3D
var _right_arm: Node3D
var _left_leg: Node3D
var _right_leg: Node3D

# Özel Titan modeli (.glb / .fbx) için otomatik animasyon ve iskelet (Skeleton3D) takibi
var _custom_anim_player: AnimationPlayer
var _custom_walk_clip: String = ""
var _custom_idle_clip: String = ""
var _custom_last_clip: String = ""
var _custom_skeleton: Skeleton3D
var _bone_indices: Dictionary = {} # slot_name -> int
var _bone_rest_rots: Dictionary = {} # slot_name -> Quaternion
var _bone_rest_hip_pos: Vector3 = Vector3.ZERO
var _has_hip_rest_pos: bool = false
var _proc_rig_joints: Dictionary = {}
var _proc_hips_base_y: float = 0.0
var _stagger_mode: String = "normal" # normal, kneel_left, kneel_right, stagger_fall, arm_recoil_l, arm_recoil_r, blind
var _stagger_timer: float = 0.0
var _left_leg_cut: bool = false
var _right_leg_cut: bool = false
var _active_wounds: Array[Dictionary] = []
var _blood_particles: CPUParticles3D
var _wound_steam_timer: float = 0.0
var _hit_react_timer: float = 0.0
var _hit_react_dir: Vector3 = Vector3.ZERO
var _dissolve_progress: float = 0.0
var _is_dissolving: bool = false
var _knockback_vel: Vector3 = Vector3.ZERO
const MAX_WOUND_DECALS: int = 28


func _ready() -> void:
	_bob_time = randf() * TAU
	_left_arm = visuals.get_node_or_null("LeftArmMesh") as Node3D
	_right_arm = visuals.get_node_or_null("RightArmMesh") as Node3D
	_left_leg = visuals.get_node_or_null("LeftLegMesh") as Node3D
	_right_leg = visuals.get_node_or_null("RightLegMesh") as Node3D
	_apply_variant_and_height(target_height_m)
	_load_custom_titan_model()


func configure_variant(variant_idx: int, desired_height_m: float = -1.0) -> void:
	variant = clampi(variant_idx, 0, 2) as TitanVariant
	var h: float = desired_height_m
	if h <= 0.0:
		match variant:
			TitanVariant.HEAVY_15M:
				h = CUSTOM_ASSETS.TITAN_HEAVY_TARGET_HEIGHT
			TitanVariant.PURE_15M:
				h = CUSTOM_ASSETS.TITAN_PURE_TARGET_HEIGHT
			TitanVariant.FAST_SMALL:
				h = (CUSTOM_ASSETS.TITAN_FAST_MIN_HEIGHT + CUSTOM_ASSETS.TITAN_FAST_MAX_HEIGHT) * 0.5
	target_height_m = h
	if is_node_ready():
		_apply_variant_and_height(h)
		_load_custom_titan_model()


func _apply_variant_and_height(desired_h: float) -> void:
	scale = Vector3.ONE
	height_meters = maxf(2.5, desired_h)

	match variant:
		TitanVariant.HEAVY_15M:
			turn_speed = 0.56
			move_speed = 2.4
			awareness_range = 115.0
		TitanVariant.FAST_SMALL:
			turn_speed = 1.85
			move_speed = 6.8
			awareness_range = 135.0
		_:
			turn_speed = 0.85
			move_speed = 3.4
			awareness_range = 120.0

	var body_ratio: float = height_meters / BASE_PLACEHOLDER_HEIGHT
	var width_mult: float = 1.14 if variant == TitanVariant.HEAVY_15M else (0.94 if variant == TitanVariant.FAST_SMALL else 1.0)

	if body_collision != null:
		var cap: CapsuleShape3D = (body_collision.shape.duplicate() if body_collision.shape is CapsuleShape3D else CapsuleShape3D.new()) as CapsuleShape3D
		cap.height = maxf(2.4, height_meters * 0.96)
		cap.radius = clampf(height_meters * 0.135 * width_mult, 0.65, 2.5)
		body_collision.shape = cap
		body_collision.position = Vector3(0.0, cap.height * 0.5, 0.0)

	var nape_y: float = height_meters * 0.82
	var nape_z: float = maxf(0.55, height_meters * 0.105 * width_mult)
	if nape_hitbox != null:
		nape_hitbox.position = Vector3(0.0, nape_y, nape_z)
		var nape_col: CollisionShape3D = nape_hitbox.get_node_or_null("CollisionShape3D") as CollisionShape3D
		if nape_col != null:
			var box: BoxShape3D = (nape_col.shape.duplicate() if nape_col.shape is BoxShape3D else BoxShape3D.new()) as BoxShape3D
			var nape_w: float = clampf(height_meters * 0.19 * width_mult, 1.4, 3.2)
			var nape_h: float = clampf(height_meters * 0.175, 1.35, 2.9)
			var nape_d: float = clampf(height_meters * 0.145, 1.2, 2.3)
			box.size = Vector3(nape_w, nape_h, nape_d)
			nape_col.shape = box

	var nape_marker: Node3D = visuals.get_node_or_null("NapeMarkerMesh") as Node3D
	if nape_marker != null:
		nape_marker.position = Vector3(0.0, nape_y, maxf(0.45, nape_z * 0.86))
		nape_marker.scale = Vector3.ONE * clampf(body_ratio, 0.42, 1.18)

	for child in visuals.get_children():
		if child.name == "NapeMarkerMesh" or child.name == "CustomTitanModel":
			continue
		if child is Node3D:
			var node3d: Node3D = child as Node3D
			if not node3d.has_meta("base_pos"):
				node3d.set_meta("base_pos", node3d.position)
				node3d.set_meta("base_scale", node3d.scale)
			var b_pos: Vector3 = node3d.get_meta("base_pos")
			var b_scale: Vector3 = node3d.get_meta("base_scale")
			node3d.position = Vector3(b_pos.x * body_ratio * width_mult, b_pos.y * body_ratio, b_pos.z * body_ratio * width_mult)
			node3d.scale = Vector3(b_scale.x * body_ratio * width_mult, b_scale.y * body_ratio, b_scale.z * body_ratio * width_mult)

	TITAN_MATERIALS.apply_to_placeholder(visuals, int(variant))

	if defeat_particles != null:
		defeat_particles.position = Vector3(0.0, height_meters * 0.5, 0.0)
		defeat_particles.emission_sphere_radius = maxf(1.0, height_meters * 0.19)
		defeat_particles.scale_amount_min = maxf(0.35, body_ratio * 0.7)
		defeat_particles.scale_amount_max = maxf(0.9, body_ratio * 2.4)


func _load_custom_titan_model() -> void:
	_custom_anim_player = null
	_custom_walk_clip = ""
	_custom_idle_clip = ""
	_custom_last_clip = ""
	_custom_skeleton = null
	_bone_indices.clear()
	_bone_rest_rots.clear()
	_has_hip_rest_pos = false
	_proc_rig_joints.clear()

	var old_custom: Node = visuals.get_node_or_null("CustomTitanModel")
	if old_custom != null:
		old_custom.queue_free()
	var old_proc: Node = visuals.get_node_or_null("TitanProceduralRig")
	if old_proc != null:
		old_proc.queue_free()

	var model_path: String = CUSTOM_ASSETS.get_titan_model_path(int(variant))
	var use_proc_rig: bool = bool(CUSTOM_ASSETS.USE_PROCEDURAL_RIG_MODELS)

	if not use_proc_rig and not model_path.is_empty():
		var custom_instance: Node3D = CUSTOM_ASSETS.instantiate_model(model_path, 1.0, "CustomTitanModel")
		if custom_instance != null:
			# AABB üzerinden tam hedef boyuna ölçekle, yere oturt ve yüzünü -Z (oyuncu yönüne) çevir
			var user_mult: float = CUSTOM_ASSETS.get_titan_scale_mult(int(variant))
			var yaw_offset_deg: float = CUSTOM_ASSETS.TITAN_MODEL_FACING_OFFSET_DEG
			CUSTOM_ASSETS.fit_model_to_height(custom_instance, height_meters, user_mult, yaw_offset_deg)
			TITAN_MATERIALS.apply_to_custom_model(custom_instance, int(variant))

			for child in visuals.get_children():
				if child.name != "NapeMarkerMesh" and child is Node3D:
					(child as Node3D).visible = false
			visuals.add_child(custom_instance)
			_bind_custom_titan_animation(custom_instance)
			return

	# Tam rigli (kalça, omurga, göğüs, boyun, kafa, çene, omuz, dirsek, diz) prosedürel dev oluştur
	var proc_titan: Node3D = RIG_BUILDER.build_titan_rig(int(variant), height_meters)
	for child in visuals.get_children():
		if child.name != "NapeMarkerMesh" and child is Node3D:
			(child as Node3D).visible = false
	visuals.add_child(proc_titan)
	if proc_titan.has_meta("rig_joints"):
		_proc_rig_joints = proc_titan.get_meta("rig_joints")
		var hips_node: Node3D = _proc_rig_joints.get("hips") as Node3D
		if hips_node != null:
			_proc_hips_base_y = hips_node.position.y


func _bind_custom_titan_animation(custom_root: Node3D) -> void:
	_custom_anim_player = _find_node_of_type(custom_root, "AnimationPlayer") as AnimationPlayer
	if _custom_anim_player != null:
		var anim_list: PackedStringArray = _custom_anim_player.get_animation_list()
		for raw_name in anim_list:
			var lower: String = raw_name.to_lower()
			if lower == "reset" or lower == "t-pose" or lower == "tpose":
				continue
			if _custom_walk_clip.is_empty() and ("walk" in lower or "run" in lower or "march" in lower or "chase" in lower or "move" in lower):
				_custom_walk_clip = raw_name
			elif _custom_idle_clip.is_empty() and ("idle" in lower or "breath" in lower or "stand" in lower):
				_custom_idle_clip = raw_name

	_custom_skeleton = _find_node_of_type(custom_root, "Skeleton3D") as Skeleton3D
	if _custom_skeleton != null:
		_bind_humanoid_bones(_custom_skeleton)


func _find_node_of_type(root: Node, type_name: String) -> Node:
	var stack: Array[Node] = [root]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur.is_class(type_name):
			return cur
		for child in cur.get_children():
			stack.append(child)
	return null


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


func _physics_process(delta: float) -> void:
	if is_defeated:
		if _is_dissolving:
			_dissolve_progress = minf(1.0, _dissolve_progress + delta * 0.65)
			visuals.scale = Vector3.ONE * maxf(0.1, 1.0 - _dissolve_progress * 0.16)
			if _dissolve_progress >= 1.0:
				_is_dissolving = false
				visuals.visible = false
				visuals.scale = Vector3.ONE
		_respawn_timer -= delta
		if _respawn_timer <= 0.0:
			_respawn()
		return

	if _hit_react_timer > 0.0:
		_hit_react_timer = maxf(0.0, _hit_react_timer - delta)

	if _stagger_timer > 0.0:
		_stagger_timer = maxf(0.0, _stagger_timer - delta)
		if _stagger_timer <= 0.0:
			_stagger_mode = "normal"
			_left_leg_cut = false
			_right_leg_cut = false

	# Yara izi yenileme, shader soluklaşması ve buharlama
	if not _active_wounds.is_empty():
		var next_wounds: Array[Dictionary] = []
		for entry in _active_wounds:
			entry["life"] = float(entry["life"]) + delta
			var frac: float = float(entry["life"]) / float(entry["max_life"])
			var mesh: MeshInstance3D = entry["mesh"] as MeshInstance3D
			if frac >= 1.0:
				if mesh != null and is_instance_valid(mesh):
					mesh.queue_free()
			else:
				if mesh != null and is_instance_valid(mesh):
					mesh.scale = Vector3(maxf(0.25, 1.0 - frac * 0.58), maxf(0.22, 1.0 - frac * 0.72), 1.0)
					var fade_val: float = clampf((1.0 - frac * frac) * 0.96, 0.0, 1.0)
					if mesh.material_override is ShaderMaterial:
						(mesh.material_override as ShaderMaterial).set_shader_parameter("fade", fade_val)
					elif mesh.material_override is StandardMaterial3D:
						(mesh.material_override as StandardMaterial3D).albedo_color.a = fade_val
				next_wounds.append(entry)
		_active_wounds = next_wounds
		_wound_steam_timer += delta
		if _wound_steam_timer >= 0.28 and defeat_particles != null:
			_wound_steam_timer = 0.0
			defeat_particles.restart()
			defeat_particles.emitting = true

	var is_staggered: bool = _stagger_mode != "normal"
	_player = _find_nearest_player()
	var walking: bool = false

	if _knockback_vel.length_squared() > 0.08:
		velocity.x = _knockback_vel.x
		velocity.z = _knockback_vel.z
		velocity.y = 0.0
		_knockback_vel = _knockback_vel.move_toward(Vector3.ZERO, 26.0 * delta)
		move_and_slide()
	elif _player != null and not is_staggered:
		var to_player: Vector3 = _player.global_position - global_position
		var dist: float = Vector2(to_player.x, to_player.z).length()
		var stop_dist: float = maxf(2.6, height_meters * 0.36)
		if dist < awareness_range and dist > stop_dist:
			var desired_yaw: float = atan2(-to_player.x, -to_player.z)
			rotation.y = lerp_angle(rotation.y, desired_yaw, turn_speed * delta)
			var step_dir: Vector3 = Vector3(to_player.x, 0.0, to_player.z).normalized()
			velocity.x = step_dir.x * move_speed
			velocity.z = step_dir.z * move_speed
			velocity.y = 0.0
			move_and_slide()
			walking = true

	var gait_speed: float = 1.65 if variant == TitanVariant.HEAVY_15M else (5.2 if variant == TitanVariant.FAST_SMALL else 2.55)
	_bob_time += delta * (gait_speed if walking else (2.4 if is_staggered else 1.25))

	_update_custom_titan_animation(walking, delta)
	_update_proc_rig_animation(walking, delta)
	_update_visual_gait(walking, delta)


func _set_joint_rot(joint_name: String, euler_deg: Vector3, blend: float) -> void:
	var n: Node3D = _proc_rig_joints.get(joint_name) as Node3D
	if n == null:
		return
	n.rotation.x = lerp_angle(n.rotation.x, deg_to_rad(euler_deg.x), blend)
	n.rotation.y = lerp_angle(n.rotation.y, deg_to_rad(euler_deg.y), blend)
	n.rotation.z = lerp_angle(n.rotation.z, deg_to_rad(euler_deg.z), blend)


func _update_proc_rig_animation(walking: bool, delta: float) -> void:
	if _proc_rig_joints.is_empty():
		return
	var blend: float = clampf(1.0 - exp(-11.0 * delta), 0.05, 1.0)
	var s: float = sin(_bob_time)
	var c: float = cos(_bob_time)
	var s2: float = sin(_bob_time * 2.0)
	var hips_node: Node3D = _proc_rig_joints.get("hips") as Node3D
	var bounce_scale: float = clampf(height_meters / 15.0, 0.35, 1.15)

	# DİKKAT (Godot 4 Sağ El Kuralı, Ön = -Z):
	# - jaw NEGATİF rotation.x -> alt çeneyi AŞAĞI sarkıtıp ağzı KOCAMAN açar
	# - l_shoulder/r_shoulder dışa açılış: sol -Z, sağ +Z
	# - l_fingers/r_fingers: +X pençeyi kapatır, -X pençeyi açar
	# - l_ankle/r_ankle/l_toe/r_toe: +X parmak yukarı, -X parmak aşağı
	# Eklem hasarı animasyonları (animeye birebir uygun diz çökme / devrilme / körleşme)
	if _stagger_mode == "kneel_left" or _stagger_mode == "kneel_right":
		var k_sign: float = 1.0 if _stagger_mode == "kneel_left" else -1.0
		_set_joint_rot("waist", Vector3(-16.0, k_sign * 14.0, -k_sign * 12.0), blend)
		_set_joint_rot("torso", Vector3(-22.0, k_sign * 10.0, -k_sign * 8.0), blend)
		_set_joint_rot("chest", Vector3(-18.0, -k_sign * 8.0, k_sign * 6.0), blend)
		_set_joint_rot("neck", Vector3(24.0, -k_sign * 6.0, 0.0), blend)
		_set_joint_rot("head", Vector3(28.0 + sin(_bob_time * 4.0) * 5.0, k_sign * 12.0, -k_sign * 10.0), blend)
		_set_joint_rot("jaw", Vector3(-56.0 - absf(s) * 14.0, 0.0, 0.0), blend)
		if _stagger_mode == "kneel_left":
			_set_joint_rot("l_hip", Vector3(52.0, 0.0, -8.0), blend)
			_set_joint_rot("l_knee", Vector3(-112.0, 0.0, 0.0), blend)
			_set_joint_rot("r_hip", Vector3(-52.0, 0.0, 10.0), blend)
			_set_joint_rot("r_knee", Vector3(-76.0, 0.0, 0.0), blend)
			_set_joint_rot("l_shoulder", Vector3(78.0, 0.0, -28.0), blend)
			_set_joint_rot("r_shoulder", Vector3(-12.0, 0.0, 42.0), blend)
		else:
			_set_joint_rot("r_hip", Vector3(52.0, 0.0, 8.0), blend)
			_set_joint_rot("r_knee", Vector3(-112.0, 0.0, 0.0), blend)
			_set_joint_rot("l_hip", Vector3(-52.0, 0.0, -10.0), blend)
			_set_joint_rot("l_knee", Vector3(-76.0, 0.0, 0.0), blend)
			_set_joint_rot("r_shoulder", Vector3(78.0, 0.0, 28.0), blend)
			_set_joint_rot("l_shoulder", Vector3(-12.0, 0.0, -42.0), blend)
		if hips_node != null:
			hips_node.position.y = lerpf(hips_node.position.y, _proc_hips_base_y * 0.61, blend)
		return

	if _stagger_mode == "stagger_fall":
		_set_joint_rot("waist", Vector3(-28.0, s * 5.0, 0.0), blend)
		_set_joint_rot("torso", Vector3(-26.0, -s * 4.0, 0.0), blend)
		_set_joint_rot("head", Vector3(28.0, s * 10.0, 0.0), blend)
		_set_joint_rot("jaw", Vector3(-62.0, 0.0, 0.0), blend)
		_set_joint_rot("l_hip", Vector3(64.0, 0.0, -14.0), blend)
		_set_joint_rot("l_knee", Vector3(-108.0, 0.0, 0.0), blend)
		_set_joint_rot("r_hip", Vector3(64.0, 0.0, 14.0), blend)
		_set_joint_rot("r_knee", Vector3(-108.0, 0.0, 0.0), blend)
		_set_joint_rot("l_shoulder", Vector3(94.0, 0.0, -34.0), blend)
		_set_joint_rot("r_shoulder", Vector3(94.0, 0.0, 34.0), blend)
		if hips_node != null:
			hips_node.position.y = lerpf(hips_node.position.y, _proc_hips_base_y * 0.43, blend)
		return

	if _stagger_mode == "arm_recoil_l" or _stagger_mode == "arm_recoil_r":
		var a_sign: float = 1.0 if _stagger_mode == "arm_recoil_l" else -1.0
		_set_joint_rot("waist", Vector3(10.0, -a_sign * 22.0, a_sign * 14.0), blend)
		_set_joint_rot("head", Vector3(-14.0, a_sign * 24.0, a_sign * 12.0), blend)
		_set_joint_rot("jaw", Vector3(-52.0, 0.0, 0.0), blend)
		_set_joint_rot("l_shoulder", Vector3(-48.0 if _stagger_mode == "arm_recoil_l" else 28.0, 0.0, -38.0 if _stagger_mode == "arm_recoil_l" else -16.0), blend)
		_set_joint_rot("r_shoulder", Vector3(-48.0 if _stagger_mode == "arm_recoil_r" else 28.0, 0.0, 38.0 if _stagger_mode == "arm_recoil_r" else 16.0), blend)
		if hips_node != null:
			hips_node.position.y = lerpf(hips_node.position.y, _proc_hips_base_y * 0.91, blend)
		return

	if _stagger_mode == "blind":
		_set_joint_rot("waist", Vector3(12.0, s * 10.0, 0.0), blend)
		_set_joint_rot("head", Vector3(-22.0, -s * 24.0, s * 12.0), blend)
		_set_joint_rot("jaw", Vector3(-58.0, 0.0, 0.0), blend)
		_set_joint_rot("l_shoulder", Vector3(118.0, 18.0, -14.0), blend)
		_set_joint_rot("l_elbow", Vector3(94.0, 0.0, 0.0), blend)
		_set_joint_rot("r_shoulder", Vector3(118.0, -18.0, 14.0), blend)
		_set_joint_rot("r_elbow", Vector3(94.0, 0.0, 0.0), blend)
		if hips_node != null:
			hips_node.position.y = lerpf(hips_node.position.y, _proc_hips_base_y * 0.85, blend)
		return

	if not walking:
		_set_joint_rot("waist", Vector3(-1.5 - s * 1.4, c * 2.5, s * 1.2), blend)
		_set_joint_rot("torso", Vector3(-2.0 - s * 1.8, -c * 2.0, -s * 1.0), blend)
		_set_joint_rot("chest", Vector3(-s * 2.6, c * 4.0, 0.0), blend)
		_set_joint_rot("neck", Vector3(2.0 + s * 1.8, -c * 3.5, s * 2.0), blend)
		_set_joint_rot("head", Vector3(s * 3.0, c * 9.0, s * 2.5), blend)
		_set_joint_rot("jaw", Vector3(-24.0 - absf(s) * 22.0, 0.0, 0.0), blend)
		_set_joint_rot("tongue", Vector3(16.0 + absf(s) * 14.0, s2 * 18.0, c * 8.0), blend)
		_set_joint_rot("l_clavicle", Vector3(0.0, 0.0, -2.0 - s * 2.0), blend)
		_set_joint_rot("r_clavicle", Vector3(0.0, 0.0, 2.0 + s * 2.0), blend)
		_set_joint_rot("l_shoulder", Vector3(12.0 + s * 4.0, 0.0, -11.0), blend)
		_set_joint_rot("l_elbow", Vector3(22.0, 0.0, 0.0), blend)
		_set_joint_rot("l_wrist", Vector3(-8.0 + s * 6.0, 0.0, -8.0), blend)
		_set_joint_rot("l_fingers", Vector3(18.0 + absf(s) * 22.0, 0.0, 0.0), blend)
		_set_joint_rot("r_shoulder", Vector3(12.0 - s * 4.0, 0.0, 11.0), blend)
		_set_joint_rot("r_elbow", Vector3(22.0, 0.0, 0.0), blend)
		_set_joint_rot("r_wrist", Vector3(-8.0 - s * 6.0, 0.0, 8.0), blend)
		_set_joint_rot("r_fingers", Vector3(18.0 + absf(c) * 22.0, 0.0, 0.0), blend)
		_set_joint_rot("l_hip", Vector3(2.0, 0.0, -2.0), blend)
		_set_joint_rot("l_knee", Vector3(-4.0, 0.0, 0.0), blend)
		_set_joint_rot("l_ankle", Vector3(2.0, 0.0, 2.0), blend)
		_set_joint_rot("l_toe", Vector3(0.0, 0.0, 0.0), blend)
		_set_joint_rot("r_hip", Vector3(-2.0, 0.0, 2.0), blend)
		_set_joint_rot("r_knee", Vector3(-4.0, 0.0, 0.0), blend)
		_set_joint_rot("r_ankle", Vector3(6.0, 0.0, -2.0), blend)
		_set_joint_rot("r_toe", Vector3(-2.0, 0.0, 0.0), blend)
		if hips_node != null:
			hips_node.position.y = lerpf(hips_node.position.y, _proc_hips_base_y + s * 0.07 * bounce_scale, blend)
		return

	match variant:
		TitanVariant.HEAVY_15M:
			# Ağır hantal dev yürüyüşü: derin bel/omuz salınımı, kükreyen çene, sallanan dil, kasılan pençeler
			_set_joint_rot("waist", Vector3(-5.0, -s * 6.0, s * 4.5), blend)
			_set_joint_rot("torso", Vector3(-6.0, s * 10.0, -s * 5.0), blend)
			_set_joint_rot("chest", Vector3(-5.0, s * 12.0, c * 4.0), blend)
			_set_joint_rot("neck", Vector3(5.0, -s * 5.0, -s * 2.5), blend)
			_set_joint_rot("head", Vector3(6.0, -s * 10.0, s * 4.5), blend)
			_set_joint_rot("jaw", Vector3(-30.0 - absf(s) * 28.0, 0.0, 0.0), blend)
			_set_joint_rot("tongue", Vector3(22.0 + absf(s) * 14.0, s * 22.0, c * 8.0), blend)
			_set_joint_rot("l_clavicle", Vector3(0.0, -s * 8.0, -5.0 - maxf(0.0, s) * 6.0), blend)
			_set_joint_rot("r_clavicle", Vector3(0.0, s * 8.0, 5.0 + maxf(0.0, -s) * 6.0), blend)
			_set_joint_rot("l_hip", Vector3(s * 30.0, 0.0, -2.0), blend)
			_set_joint_rot("l_knee", Vector3(-maxf(0.0, -s) * 44.0 - 6.0, 0.0, 0.0), blend)
			_set_joint_rot("l_ankle", Vector3(maxf(0.0, s) * 16.0 - maxf(0.0, -s) * 18.0, 0.0, 2.0), blend)
			_set_joint_rot("l_toe", Vector3(maxf(0.0, -s) * 24.0, 0.0, 0.0), blend)
			_set_joint_rot("r_hip", Vector3(-s * 30.0, 0.0, 2.0), blend)
			_set_joint_rot("r_knee", Vector3(-maxf(0.0, s) * 44.0 - 6.0, 0.0, 0.0), blend)
			_set_joint_rot("r_ankle", Vector3(maxf(0.0, -s) * 16.0 - maxf(0.0, s) * 18.0, 0.0, -2.0), blend)
			_set_joint_rot("r_toe", Vector3(maxf(0.0, s) * 24.0, 0.0, 0.0), blend)
			_set_joint_rot("l_shoulder", Vector3(-s * 30.0 + 14.0, 0.0, -14.0), blend)
			_set_joint_rot("l_elbow", Vector3(26.0 + maxf(0.0, s) * 16.0, 0.0, 0.0), blend)
			_set_joint_rot("l_wrist", Vector3(-12.0 + c * 10.0, 0.0, -10.0), blend)
			_set_joint_rot("l_fingers", Vector3(28.0 + absf(s) * 26.0, 0.0, 0.0), blend)
			_set_joint_rot("r_shoulder", Vector3(s * 30.0 + 14.0, 0.0, 14.0), blend)
			_set_joint_rot("r_elbow", Vector3(26.0 + maxf(0.0, -s) * 16.0, 0.0, 0.0), blend)
			_set_joint_rot("r_wrist", Vector3(-12.0 - c * 10.0, 0.0, 10.0), blend)
			_set_joint_rot("r_fingers", Vector3(28.0 + absf(c) * 26.0, 0.0, 0.0), blend)
			if hips_node != null:
				hips_node.position.y = lerpf(hips_node.position.y, _proc_hips_base_y + absf(s) * 0.36 * bounce_scale, blend)
		TitanVariant.FAST_SMALL:
			# Hızlı anormal koşu: derin öne yatış, vahşi kol/bilek savurma, SONUNA KADAR açık ağız ve sallanan dil
			_set_joint_rot("waist", Vector3(-12.0, -s * 10.0, s * 6.0), blend)
			_set_joint_rot("torso", Vector3(-14.0, s * 16.0, -s * 6.0), blend)
			_set_joint_rot("chest", Vector3(-14.0, s * 18.0, c * 6.0), blend)
			_set_joint_rot("neck", Vector3(12.0, -s * 8.0, c * 5.0), blend)
			_set_joint_rot("head", Vector3(14.0, -s * 16.0, c * 11.0), blend)
			_set_joint_rot("jaw", Vector3(-40.0 - absf(s) * 24.0, 0.0, 0.0), blend)
			_set_joint_rot("tongue", Vector3(28.0 + absf(s) * 18.0, s2 * 28.0, c * 12.0), blend)
			_set_joint_rot("l_clavicle", Vector3(0.0, -s * 12.0, -8.0), blend)
			_set_joint_rot("r_clavicle", Vector3(0.0, s * 12.0, 8.0), blend)
			_set_joint_rot("l_hip", Vector3(s * 50.0, 0.0, -3.0), blend)
			_set_joint_rot("l_knee", Vector3(-maxf(0.0, -s) * 70.0 - 10.0, 0.0, 0.0), blend)
			_set_joint_rot("l_ankle", Vector3(maxf(0.0, s) * 20.0 - maxf(0.0, -s) * 24.0, 0.0, 0.0), blend)
			_set_joint_rot("l_toe", Vector3(maxf(0.0, -s) * 30.0, 0.0, 0.0), blend)
			_set_joint_rot("r_hip", Vector3(-s * 50.0, 0.0, 3.0), blend)
			_set_joint_rot("r_knee", Vector3(-maxf(0.0, s) * 70.0 - 10.0, 0.0, 0.0), blend)
			_set_joint_rot("r_ankle", Vector3(maxf(0.0, -s) * 20.0 - maxf(0.0, s) * 24.0, 0.0, 0.0), blend)
			_set_joint_rot("r_toe", Vector3(maxf(0.0, s) * 30.0, 0.0, 0.0), blend)
			_set_joint_rot("l_shoulder", Vector3(48.0 - s * 42.0, 0.0, -24.0), blend)
			_set_joint_rot("l_elbow", Vector3(38.0 + maxf(0.0, s) * 22.0, 0.0, 0.0), blend)
			_set_joint_rot("l_wrist", Vector3(-16.0 + s * 18.0, 0.0, -16.0), blend)
			_set_joint_rot("l_fingers", Vector3(-12.0 + absf(s) * 48.0, 0.0, 0.0), blend)
			_set_joint_rot("r_shoulder", Vector3(48.0 + s * 42.0, 0.0, 24.0), blend)
			_set_joint_rot("r_elbow", Vector3(38.0 + maxf(0.0, -s) * 22.0, 0.0, 0.0), blend)
			_set_joint_rot("r_wrist", Vector3(-16.0 - s * 18.0, 0.0, 16.0), blend)
			_set_joint_rot("r_fingers", Vector3(-12.0 + absf(c) * 48.0, 0.0, 0.0), blend)
			if hips_node != null:
				hips_node.position.y = lerpf(hips_node.position.y, _proc_hips_base_y + absf(s) * 0.46 * bounce_scale, blend)
		_:
			# Saf akılsız Titan: gevşek sarkan bilekler, açılan pençeler, ürkütücü baş sallama ve dev sırıtan ağız
			_set_joint_rot("waist", Vector3(-5.0, -s * 7.0, s * 4.5), blend)
			_set_joint_rot("torso", Vector3(-6.0, s * 11.0, -s * 4.5), blend)
			_set_joint_rot("chest", Vector3(-7.0, s * 12.0, c * 4.0), blend)
			_set_joint_rot("neck", Vector3(5.0, -s * 7.0, c * 4.5), blend)
			_set_joint_rot("head", Vector3(8.0, -s * 14.0, c * 9.0), blend)
			_set_joint_rot("jaw", Vector3(-36.0 - absf(s) * 24.0, 0.0, 0.0), blend)
			_set_joint_rot("tongue", Vector3(24.0 + absf(c) * 16.0, s * 26.0, c * 10.0), blend)
			_set_joint_rot("l_clavicle", Vector3(0.0, -s * 6.0, -4.0), blend)
			_set_joint_rot("r_clavicle", Vector3(0.0, s * 6.0, 4.0), blend)
			_set_joint_rot("l_hip", Vector3(s * 36.0, 0.0, -2.0), blend)
			_set_joint_rot("l_knee", Vector3(-maxf(0.0, -s) * 48.0 - 6.0, 0.0, 0.0), blend)
			_set_joint_rot("l_ankle", Vector3(maxf(0.0, s) * 14.0 - maxf(0.0, -s) * 18.0, 0.0, 2.0), blend)
			_set_joint_rot("l_toe", Vector3(maxf(0.0, -s) * 22.0, 0.0, 0.0), blend)
			_set_joint_rot("r_hip", Vector3(-s * 36.0, 0.0, 2.0), blend)
			_set_joint_rot("r_knee", Vector3(-maxf(0.0, s) * 48.0 - 6.0, 0.0, 0.0), blend)
			_set_joint_rot("r_ankle", Vector3(maxf(0.0, -s) * 14.0 - maxf(0.0, s) * 18.0, 0.0, -2.0), blend)
			_set_joint_rot("r_toe", Vector3(maxf(0.0, s) * 22.0, 0.0, 0.0), blend)
			_set_joint_rot("l_shoulder", Vector3(38.0 - s * 22.0, 0.0, -14.0), blend)
			_set_joint_rot("l_elbow", Vector3(26.0, 0.0, 0.0), blend)
			_set_joint_rot("l_wrist", Vector3(-20.0 + s * 14.0, 0.0, -12.0), blend)
			_set_joint_rot("l_fingers", Vector3(12.0 + absf(s) * 32.0, 0.0, 0.0), blend)
			_set_joint_rot("r_shoulder", Vector3(38.0 + s * 22.0, 0.0, 14.0), blend)
			_set_joint_rot("r_elbow", Vector3(26.0, 0.0, 0.0), blend)
			_set_joint_rot("r_wrist", Vector3(-20.0 - s * 14.0, 0.0, 12.0), blend)
			_set_joint_rot("r_fingers", Vector3(12.0 + absf(c) * 32.0, 0.0, 0.0), blend)
			if hips_node != null:
				hips_node.position.y = lerpf(hips_node.position.y, _proc_hips_base_y + absf(s) * 0.30 * bounce_scale, blend)

	if _hit_react_timer > 0.0:
		var recoil_w: float = clampf(_hit_react_timer / 0.36, 0.0, 1.0)
		var recoil_blend: float = clampf(recoil_w * 0.45, 0.0, 0.45)
		var torso_node: Node3D = _proc_rig_joints.get("torso") as Node3D
		var head_node: Node3D = _proc_rig_joints.get("head") as Node3D
		if torso_node != null:
			torso_node.rotation.z += deg_to_rad(-_hit_react_dir.x * 16.0 * recoil_blend)
			torso_node.rotation.x += deg_to_rad(_hit_react_dir.y * 12.0 * recoil_blend)
		if head_node != null:
			head_node.rotation.z += deg_to_rad(-_hit_react_dir.x * 20.0 * recoil_blend)
			head_node.rotation.y += deg_to_rad(_hit_react_dir.x * 14.0 * recoil_blend)


func _update_custom_titan_animation(walking: bool, delta: float) -> void:
	var has_active_embedded: bool = false
	if _custom_anim_player != null:
		var desired_clip: String = _custom_walk_clip if walking else _custom_idle_clip
		if not desired_clip.is_empty():
			has_active_embedded = true
			if desired_clip != _custom_last_clip:
				_custom_last_clip = desired_clip
				_custom_anim_player.play(desired_clip, 0.22)
			_custom_anim_player.speed_scale = clampf(move_speed / 3.4, 0.7, 2.0) if walking else 0.85

	if _custom_skeleton == null or _bone_indices.is_empty() or has_active_embedded:
		return

	var blend: float = clampf(1.0 - exp(-10.0 * delta), 0.05, 1.0)
	var s: float = sin(_bob_time)
	var c: float = cos(_bob_time)

	if not walking:
		_apply_bone_delta("spine", Vector3(3.0 + s * 2.0, c * 2.0, 0.0), blend)
		_apply_bone_delta("chest", Vector3(s * 2.2, 0.0, c * 1.5), blend)
		_apply_bone_delta("head", Vector3(s * 2.5, c * 6.0, 0.0), blend)
		_apply_bone_delta("l_arm", Vector3(8.0 + s * 4.0, 0.0, 6.0), blend)
		_apply_bone_delta("r_arm", Vector3(8.0 - s * 4.0, 0.0, -6.0), blend)
		_apply_bone_delta("l_thigh", Vector3.ZERO, blend)
		_apply_bone_delta("r_thigh", Vector3.ZERO, blend)
		_apply_bone_delta("l_shin", Vector3.ZERO, blend)
		_apply_bone_delta("r_shin", Vector3.ZERO, blend)
		return

	match variant:
		TitanVariant.HEAVY_15M:
			# Ağır hantal yürüyüş: geniş gövde sallantısı, ağır kol salınımı
			_apply_bone_delta("spine", Vector3(8.0, -s * 9.0, s * 5.0), blend)
			_apply_bone_delta("chest", Vector3(5.0, -s * 8.0, c * 4.0), blend)
			_apply_bone_delta("head", Vector3(-6.0, s * 8.0, -s * 3.0), blend)
			_apply_bone_delta("l_thigh", Vector3(-s * 28.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_thigh", Vector3(s * 28.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_shin", Vector3(-maxf(0.0, s) * 32.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_shin", Vector3(-maxf(0.0, -s) * 32.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_arm", Vector3(s * 28.0 + 10.0, 0.0, 8.0), blend)
			_apply_bone_delta("r_arm", Vector3(-s * 28.0 + 10.0, 0.0, -8.0), blend)
		TitanVariant.FAST_SMALL:
			# Hızlı anormal koşu: öne eğik, vahşi kol/bacak salınımı, kafa titremesi
			_apply_bone_delta("spine", Vector3(22.0, -s * 14.0, s * 6.0), blend)
			_apply_bone_delta("chest", Vector3(12.0, -s * 16.0, c * 5.0), blend)
			_apply_bone_delta("head", Vector3(-16.0, s * 14.0, c * 6.0), blend)
			_apply_bone_delta("l_thigh", Vector3(-s * 46.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_thigh", Vector3(s * 46.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_shin", Vector3(-maxf(0.0, s) * 54.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_shin", Vector3(-maxf(0.0, -s) * 54.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_arm", Vector3(-36.0 + s * 42.0, 0.0, 14.0), blend)
			_apply_bone_delta("r_arm", Vector3(-36.0 - s * 42.0, 0.0, -14.0), blend)
			_apply_bone_delta("l_forearm", Vector3(28.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_forearm", Vector3(28.0, 0.0, 0.0), blend)
		_:
			# Saf akılsız Titan: garip dik yürüyüş, uzanan kollar, sağa sola baş sallama
			_apply_bone_delta("spine", Vector3(10.0, -s * 10.0, s * 4.0), blend)
			_apply_bone_delta("chest", Vector3(6.0, -s * 10.0, c * 3.5), blend)
			_apply_bone_delta("head", Vector3(-4.0, s * 11.0, c * 5.0), blend)
			_apply_bone_delta("l_thigh", Vector3(-s * 34.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_thigh", Vector3(s * 34.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_shin", Vector3(-maxf(0.0, s) * 38.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_shin", Vector3(-maxf(0.0, -s) * 38.0, 0.0, 0.0), blend)
			_apply_bone_delta("l_arm", Vector3(-28.0 + s * 22.0, 0.0, 10.0), blend)
			_apply_bone_delta("r_arm", Vector3(-28.0 - s * 22.0, 0.0, -10.0), blend)
			_apply_bone_delta("l_forearm", Vector3(18.0, 0.0, 0.0), blend)
			_apply_bone_delta("r_forearm", Vector3(18.0, 0.0, 0.0), blend)

	if _has_hip_rest_pos and _bone_indices.has("hips"):
		var h_idx: int = int(_bone_indices["hips"])
		var hip_bob: float = absf(s) * 0.06
		var target_hp: Vector3 = _bone_rest_hip_pos + Vector3(0.0, hip_bob, 0.0)
		_custom_skeleton.set_bone_pose_position(h_idx, _custom_skeleton.get_bone_pose_position(h_idx).lerp(target_hp, blend))


func _update_visual_gait(walking: bool, delta: float) -> void:
	var s: float = sin(_bob_time)
	var smooth: float = clampf(1.0 - exp(-9.0 * delta), 0.05, 1.0)
	var bounce_scale: float = clampf(height_meters / 15.0, 0.35, 1.1)

	var target_roll: float = 0.0
	var target_pitch: float = 0.0
	var target_yaw: float = 0.0
	var target_y: float = 0.0

	if walking:
		if variant == TitanVariant.HEAVY_15M:
			target_roll = s * 0.075
			target_pitch = -0.055 - absf(s) * 0.03
			target_yaw = s * 0.09
			target_y = absf(s) * 0.34 * bounce_scale
		elif variant == TitanVariant.FAST_SMALL:
			target_roll = s * 0.13
			target_pitch = -0.14 - absf(s) * 0.05
			target_yaw = s * 0.16
			target_y = absf(s) * 0.42 * bounce_scale
		else:
			target_roll = s * 0.065
			target_pitch = -0.07 - absf(s) * 0.025
			target_yaw = s * 0.11
			target_y = absf(s) * 0.28 * bounce_scale
	else:
		target_roll = s * 0.02
		target_y = s * 0.05 * bounce_scale

	visuals.rotation.z = lerpf(visuals.rotation.z, target_roll, smooth)
	visuals.rotation.x = lerpf(visuals.rotation.x, target_pitch, smooth)
	visuals.rotation.y = lerpf(visuals.rotation.y, target_yaw, smooth)
	visuals.position.y = lerpf(visuals.position.y, target_y, smooth)

	var limb_swing: float = 0.56 if (walking and variant == TitanVariant.FAST_SMALL) else (0.40 if walking else 0.07)
	if _left_arm != null and _left_arm.visible:
		_left_arm.rotation.x = s * limb_swing
	if _right_arm != null and _right_arm.visible:
		_right_arm.rotation.x = -s * limb_swing
	if _left_leg != null and _left_leg.visible:
		_left_leg.rotation.x = -s * (limb_swing * 0.65)
	if _right_leg != null and _right_leg.visible:
		_right_leg.rotation.x = s * (limb_swing * 0.65)


func _find_nearest_player() -> Node3D:
	var best: Node3D = null
	var best_d2: float = INF
	for node in get_tree().get_nodes_in_group("player"):
		if node is Node3D:
			var d2: float = global_position.distance_squared_to((node as Node3D).global_position)
			if d2 < best_d2:
				best_d2 = d2
				best = node as Node3D
	return best


func defeat(impact_speed: float) -> void:
	defeat_directional(impact_speed, Vector3(1.0, 0.3, 0.0).normalized(), Vector3.BACK)


func defeat_directional(impact_speed: float, blade_tangent: Vector3, hit_normal: Vector3) -> void:
	if is_defeated:
		return
	var nape_pivot: Node3D = _proc_rig_joints.get("neck", _proc_rig_joints.get("torso")) as Node3D
	if nape_pivot != null:
		_attach_slash_wound_directional(nape_pivot, "nape", -24.0, blade_tangent, hit_normal, true)
		_emit_blood_burst(nape_pivot.global_position)
	apply_synced_defeat(impact_speed)
	NetworkManager.report_titan_kill(name, impact_speed)
	var local_player: Node = _find_local_player()
	if local_player != null and local_player.has_method("register_nape_kill"):
		local_player.call("register_nape_kill", impact_speed)


func apply_synced_defeat(_impact_speed: float) -> void:
	if is_defeated:
		return
	is_defeated = true
	_respawn_timer = respawn_delay
	_dissolve_progress = 0.0
	_is_dissolving = true
	_knockback_vel = Vector3.ZERO
	_hit_react_timer = 0.0
	_stagger_timer = 0.0
	_stagger_mode = "normal"

	# Kademeli buharlaşma/dissolve aşaması boyunca görünür kalıp buharla erir
	body_collision.set_deferred("disabled", true)
	nape_hitbox.set_deferred("monitoring", false)
	nape_hitbox.set_deferred("monitorable", false)

	if defeat_particles != null:
		defeat_particles.restart()
		defeat_particles.emitting = true


func _find_local_player() -> Node:
	for node in get_tree().get_nodes_in_group("player"):
		if node.has_method("is_local_player") and bool(node.call("is_local_player")):
			return node
	return get_tree().get_first_node_in_group("player")


func hit_joint(zone: String, slash_angle_deg: float = -28.0) -> void:
	var rad := deg_to_rad(slash_angle_deg)
	var tangent := Vector3(cos(rad), sin(rad), 0.0)
	hit_joint_directional(zone, slash_angle_deg, tangent, Vector3(0.0, 0.0, -1.0), zone == "nape")


func hit_joint_directional(
	zone: String,
	slash_angle_deg: float,
	blade_tangent: Vector3,
	hit_normal: Vector3,
	is_nape_crit: bool = false
) -> void:
	if is_defeated:
		return
	if zone == "nape":
		defeat_directional(28.0, blade_tangent, hit_normal)
		return
	_hit_react_timer = 0.36
	_hit_react_dir = blade_tangent.normalized() if blade_tangent.length_squared() > 0.001 else Vector3.RIGHT
	if zone == "l_knee" or zone == "l_ankle":
		_left_leg_cut = true
		_stagger_mode = "stagger_fall" if _right_leg_cut else "kneel_left"
		_stagger_timer = 6.8 if _right_leg_cut else 5.4
	elif zone == "r_knee" or zone == "r_ankle":
		_right_leg_cut = true
		_stagger_mode = "stagger_fall" if _left_leg_cut else "kneel_right"
		_stagger_timer = 6.8 if _left_leg_cut else 5.4
	elif zone == "l_shoulder" or zone == "l_elbow":
		if _stagger_mode == "normal":
			_stagger_mode = "arm_recoil_l"
			_stagger_timer = 3.0
	elif zone == "r_shoulder" or zone == "r_elbow":
		if _stagger_mode == "normal":
			_stagger_mode = "arm_recoil_r"
			_stagger_timer = 3.0
	elif zone == "head":
		if _stagger_mode == "normal":
			_stagger_mode = "blind"
			_stagger_timer = 3.8

	var pivot: Node3D = _proc_rig_joints.get(zone, _proc_rig_joints.get("torso")) as Node3D
	if pivot != null:
		_emit_blood_burst(pivot.global_position)
		_attach_slash_wound_directional(pivot, zone, slash_angle_deg, blade_tangent, hit_normal, is_nape_crit)


func apply_knockback_and_stun(impulse: Vector3, stun_sec: float = 3.0) -> void:
	if is_defeated:
		return
	# Geri tepme kapalı — saf Titanlar yerinde sersemler, fırlatılmaz
	_knockback_vel = Vector3.ZERO
	_stagger_mode = "stagger_fall" if stun_sec >= 2.2 else "arm_recoil_l"
	_stagger_timer = maxf(_stagger_timer, stun_sec)
	_hit_react_timer = 0.28
	_hit_react_dir = impulse.normalized() if impulse.length_squared() > 0.001 else Vector3.BACK
	if defeat_particles != null:
		defeat_particles.restart()
		defeat_particles.emitting = true


func get_joint_world_positions() -> Dictionary:
	var out: Dictionary = {}
	for k in ["l_knee", "r_knee", "l_ankle", "r_ankle", "l_shoulder", "r_shoulder", "l_elbow", "r_elbow", "head", "torso"]:
		var node: Node3D = _proc_rig_joints.get(k) as Node3D
		if node != null:
			out[k] = node.global_position
	return out


func _emit_blood_burst(world_pos: Vector3) -> void:
	if _blood_particles == null:
		_blood_particles = CPUParticles3D.new()
		_blood_particles.one_shot = true
		_blood_particles.explosiveness = 0.92
		_blood_particles.amount = 34
		_blood_particles.lifetime = 0.95
		_blood_particles.direction = Vector3(0.0, 0.55, 1.0)
		_blood_particles.spread = 68.0
		_blood_particles.initial_velocity_min = 6.5
		_blood_particles.initial_velocity_max = 15.0
		_blood_particles.gravity = Vector3(0.0, -22.0, 0.0)
		var drop := SphereMesh.new()
		drop.radius = 0.14
		drop.height = 0.34
		var mat := StandardMaterial3D.new()
		mat.albedo_color = Color(0.68, 0.05, 0.07)
		mat.roughness = 0.25
		drop.material = mat
		_blood_particles.mesh = drop
		get_parent().add_child(_blood_particles)
	_blood_particles.global_position = world_pos
	_blood_particles.restart()
	_blood_particles.emitting = true


func _attach_slash_wound(pivot: Node3D, zone: String, angle_deg: float) -> void:
	var rad := deg_to_rad(angle_deg)
	_attach_slash_wound_directional(pivot, zone, angle_deg, Vector3(cos(rad), sin(rad), 0.0), Vector3(0.0, 0.0, -1.0), zone == "nape")


func _attach_slash_wound_directional(
	pivot: Node3D,
	zone: String,
	angle_deg: float,
	blade_tangent: Vector3,
	hit_normal: Vector3,
	is_nape_crit: bool
) -> void:
	# Ring-buffer sınırı: en eski kesik izini temizle ve geri dönüştür
	while _active_wounds.size() >= MAX_WOUND_DECALS:
		var oldest: Dictionary = _active_wounds.pop_front()
		var old_mesh: MeshInstance3D = oldest.get("mesh") as MeshInstance3D
		if old_mesh != null and is_instance_valid(old_mesh):
			old_mesh.queue_free()

	var s: float = height_meters / 15.0
	var wound := MeshInstance3D.new()
	var quad := QuadMesh.new()
	var w_width: float = (2.8 if zone == "torso" else (2.2 if zone == "nape" else (1.8 if zone == "head" else 1.75))) * s
	quad.size = Vector2(w_width, w_width * (0.48 if is_nape_crit else 0.34))
	wound.mesh = quad
	var mat: ShaderMaterial = TITAN_MATERIALS.build_wound_decal_material(is_nape_crit, 1.35 if is_nape_crit else 1.05)
	wound.material_override = mat

	if zone == "l_ankle" or zone == "r_ankle" or zone == "nape":
		wound.position = Vector3(0.0, 0.15 * s, (0.95 if zone == "nape" else 0.68) * s)
	elif zone == "head":
		wound.position = Vector3(0.0, 1.3 * s, -1.32 * s)
	elif zone == "torso":
		wound.position = Vector3(0.0, 1.25 * s, -1.68 * s)
	else:
		wound.position = Vector3(0.0, -0.05 * s, -0.78 * s)

	# blade_tangent ve hit_normal'a göre yüzey düzleminde hizala
	var n: Vector3 = hit_normal.normalized() if hit_normal.length_squared() > 0.001 else Vector3(0.0, 0.0, -1.0)
	var proj_t: Vector3 = blade_tangent - n * blade_tangent.dot(n)
	if proj_t.length_squared() > 0.001:
		proj_t = proj_t.normalized()
		var up_axis: Vector3 = n.cross(proj_t).normalized()
		wound.basis = Basis(proj_t, up_axis, n)
	else:
		wound.rotation_degrees = Vector3(0.0, 0.0, angle_deg)

	pivot.add_child(wound)
	_active_wounds.append({"mesh": wound, "life": 0.0, "max_life": 18.0})


func _respawn() -> void:
	is_defeated = false
	_is_dissolving = false
	_dissolve_progress = 0.0
	_stagger_mode = "normal"
	_stagger_timer = 0.0
	_hit_react_timer = 0.0
	_left_leg_cut = false
	_right_leg_cut = false
	for entry in _active_wounds:
		var m: MeshInstance3D = entry["mesh"] as MeshInstance3D
		if m != null and is_instance_valid(m):
			m.queue_free()
	_active_wounds.clear()
	visuals.visible = true
	visuals.scale = Vector3.ONE
	body_collision.set_deferred("disabled", false)
	nape_hitbox.set_deferred("monitoring", true)
	nape_hitbox.set_deferred("monitorable", true)
