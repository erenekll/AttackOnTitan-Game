extends CharacterBody3D
## Attack on Titan - ODM Gear 3D Oyuncu Kontrolcüsü (Godot 4.8)
##
## Özellikler:
## - Yerde klasik WASD koşu ve zıplama
## - Sol Tık (Q): Sol kanca, Sağ Tık (E): Sağ kanca
## - İki kanca da takılıyken karakter iki noktanın tam ortasına çekilir
## - Shift / (havada Space): Gaz boost ve dinamik FOV (75 -> 95)
## - Havada momentum koruyan salınım (swing) fiziği
## - F (veya yüksek hızda Nape teması): SPIN_SLASH saldırısı

signal state_changed(state_name: String)
signal feedback_message(text: String, is_success: bool)
signal kills_changed(total_kills: int)

enum AnimState {
	IDLE,
	RUN,
	JUMP,
	LAND,
	AIR_GLIDE,
	GRAPPLE_PULL,
	DRAW_BLADES,
	COMBO_1,
	COMBO_2,
	COMBO_3,
	SPIN_SLASH,
}

@export_group("Hareket")
@export var run_speed: float = 11.5
@export var ground_accel: float = 36.0
@export var ground_decel: float = 28.0
@export var air_control_accel: float = 11.0
@export var air_drag: float = 0.08
@export var jump_velocity: float = 10.2
@export var gravity: float = 22.0

@export_group("ODM Kanca ve Gaz")
@export var max_hook_distance: float = 95.0
@export var single_pull_accel: float = 42.0
@export var dual_pull_accel: float = 64.0
@export var reel_in_speed: float = 18.0
@export var gas_boost_accel: float = 52.0
@export var max_boost_speed: float = 56.0
@export var max_gas: float = 100.0
@export var gas_burn_rate: float = 15.0
@export var gas_ground_refill_rate: float = 32.0
@export var gas_air_refill_rate: float = 3.5

@export_group("Kamera ve FOV")
@export var mouse_sensitivity: float = 0.0024
@export var min_fov: float = 75.0
@export var max_fov: float = 95.0
@export var fov_max_speed_ref: float = 48.0
@export var fov_lerp_speed: float = 8.0

@export_group("Saldırı")
@export var slash_duration: float = 0.48
@export var slash_impulse: float = 16.0
@export var min_nape_slash_speed: float = 22.0

@onready var camera_pivot: SpringArm3D = $CameraPivot
@onready var camera: Camera3D = $CameraPivot/Camera3D
@onready var model_pivot: Node3D = $ModelPivot
@onready var left_hook_ray: RayCast3D = $LeftHookRay
@onready var right_hook_ray: RayCast3D = $RightHookRay
@onready var slash_hitbox: Area3D = $SlashHitbox
@onready var boost_particles: CPUParticles3D = $ModelPivot/BoostParticles

var current_state: AnimState = AnimState.IDLE
var gas: float = 100.0
var kills: int = 0

var left_hook_active: bool = false
var right_hook_active: bool = false
var left_hook_point: Vector3 = Vector3.ZERO
var right_hook_point: Vector3 = Vector3.ZERO
var left_rope_length: float = 0.0
var right_rope_length: float = 0.0

var left_can_hook: bool = false
var right_can_hook: bool = false
var is_boosting: bool = false
var is_slashing: bool = false
var blades_drawn: bool = false
var is_drawing_blades: bool = false

# Kasırga Bitirici — bekleme süresiz, basılı tuttukça gaz/tork kontrollü kinetik hareket
var kasirga_holding: bool = false
var kasirga_hold_time: float = 0.0
var kasirga_phase: String = "IDLE" # IDLE, WINDUP, ACCEL, OVERDRIVE, DECAY
var kasirga_torque: float = 0.0
var kasirga_angular_speed_deg: float = 0.0
var kasirga_inertia_deg: float = 0.0
var speed_line_intensity: float = 0.0
var kasirga_shock_pulse: bool = false
var camera_trauma: float = 0.0

const KASIRGA_WINDUP_END: float = 0.35
const KASIRGA_ACCEL_END: float = 1.10
const KASIRGA_MIN_FOV: float = 72.0
const KASIRGA_MAX_FOV: float = 94.0

const CUSTOM_ASSETS := preload("res://scripts/custom_asset_config.gd")
const TITAN_MATERIALS := preload("res://scripts/titan_materials.gd")
const RIG_BUILDER := preload("res://scripts/procedural_rig_builder.gd")
const TRANSFORM_MANAGER_SCRIPT := preload("res://scripts/titan_transformation_manager.gd")

# Gaz tankı jetpack (Space basılı tutma) ve Savaş Titanı dönüşüm yöneticisi
@export var jetpack_thrust_accel: float = 33.5
@export var jetpack_max_ascend_speed: float = 19.5
@export var jetpack_gas_burn_rate: float = 18.5
var is_jetpack_firing: bool = false
var _transform_manager: Node = null

var _yaw: float = 0.0
var _pitch: float = -0.12
var _slash_timer: float = 0.0
var _combo_step: int = 0
var _combo_duration: float = 0.42
var _combo_queued: bool = false
var _combo_last_completed: int = 0
var _combo_window_timer: float = 0.0
const _COMBO_WINDOW_SEC: float = 0.78
var _jump_anim_timer: float = 0.0
var _land_anim_timer: float = 0.0
var _land_duration: float = 0.24
var _was_on_floor: bool = true
var _fall_speed_peak: float = 0.0
var _draw_timer: float = 0.0
var _draw_duration: float = 0.52
var _draw_target_state: bool = false
var _draw_swapped: bool = true
var _hit_stop_timer: float = 0.0
var _hit_stop_scale: float = 0.14
var _kasirga_shock_timer: float = 0.0
var _kasirga_was_overdrive: bool = false
var _mouse_unlock_requested: bool = false
var _window_focused: bool = true
var _last_state_name: String = ""
var _net_sync_timer: float = 0.0
var _remote_target_pos: Vector3 = Vector3.ZERO
var _remote_target_yaw: float = 0.0
var _name_label_3d: Label3D


func is_local_player() -> bool:
	if not NetworkManager.is_online():
		return true
	return is_multiplayer_authority()


func _ready() -> void:
	add_to_group("player")
	gas = max_gas
	camera.fov = min_fov
	_yaw = rotation.y
	_remote_target_pos = global_position
	_remote_target_yaw = rotation.y
	camera_pivot.rotation = Vector3(_pitch, 0.0, 0.0)
	slash_hitbox.monitoring = false
	_load_custom_player_model()

	if is_local_player():
		camera.current = true
		_ensure_transform_manager()
		call_deferred("_capture_mouse")
	else:
		camera.current = false
		_create_remote_name_tag()

	_emit_state_if_changed()


func _ensure_transform_manager() -> void:
	if _transform_manager != null and is_instance_valid(_transform_manager):
		return
	var mgr := TRANSFORM_MANAGER_SCRIPT.new()
	mgr.name = "TitanTransformationManager"
	get_tree().current_scene.call_deferred("add_child", mgr)
	mgr.call_deferred("attach_player", self)
	if mgr.has_signal("feedback_emitted"):
		mgr.connect("feedback_emitted", func(txt: String, ok: bool) -> void: feedback_message.emit(txt, ok))
	_transform_manager = mgr


func _create_remote_name_tag() -> void:
	var peer_id := get_multiplayer_authority()
	var display_name := str(NetworkManager.players.get(peer_id, {}).get("name", "İzci #%d" % peer_id))
	_name_label_3d = Label3D.new()
	_name_label_3d.text = display_name
	_name_label_3d.font_size = 38
	_name_label_3d.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_name_label_3d.position = Vector3(0.0, 2.15, 0.0)
	_name_label_3d.modulate = Color(0.88, 0.96, 0.92)
	add_child(_name_label_3d)


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_IN:
		_window_focused = true
		if not _mouse_unlock_requested:
			_capture_mouse()
	elif what == NOTIFICATION_APPLICATION_FOCUS_OUT:
		_window_focused = false


func _input(event: InputEvent) -> void:
	if not is_local_player():
		return
	if event.is_action_pressed("toggle_mouse"):
		if _is_mouse_captured():
			_mouse_unlock_requested = true
			Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
		else:
			_capture_mouse()
		get_viewport().set_input_as_handled()
		return

	if event.is_action_pressed("reset_scene"):
		get_tree().reload_current_scene()
		return

	if event is InputEventMouseButton and event.pressed:
		if not _is_mouse_captured():
			_capture_mouse()
			get_viewport().set_input_as_handled()
			return

	# Fare dönüşü _input içinde işlenir; böylece hiçbir HUD/Control düğümü hareketi yutmaz.
	# Godot 4.8 gömülü pencere (embedded game) modunda capture gecikse bile dönüş çalışır.
	if event is InputEventMouseMotion:
		if _is_mouse_captured() or (not _mouse_unlock_requested and _window_focused):
			_apply_mouse_look(event.relative)
		return

func _unhandled_input(event: InputEvent) -> void:
	if not is_local_player():
		return
	if not _is_mouse_captured():
		return
	if is_titan_form():
		return

	if event.is_action_pressed("hook_left"):
		_try_attach_hook(true)
	elif event.is_action_released("hook_left"):
		left_hook_active = false

	if event.is_action_pressed("hook_right"):
		_try_attach_hook(false)
	elif event.is_action_released("hook_right"):
		right_hook_active = false

	if event.is_action_pressed("attack_combo"):
		trigger_combo_attack()

	if event.is_action_pressed("slash"):
		kasirga_holding = true
		if not blades_drawn:
			blades_drawn = true
			_draw_target_state = true
			_draw_swapped = true
			_draw_timer = 0.0
			is_drawing_blades = false
	elif event.is_action_released("slash"):
		kasirga_holding = false

	if event.is_action_pressed("toggle_blades"):
		toggle_blades()

	if event.is_action_pressed("transform_titan"):
		_ensure_transform_manager()
		if _transform_manager != null and _transform_manager.has_method("try_toggle_transform"):
			_transform_manager.call("try_toggle_transform")


func _apply_mouse_look(relative: Vector2) -> void:
	_yaw -= relative.x * mouse_sensitivity
	_pitch = clamp(_pitch - relative.y * mouse_sensitivity, deg_to_rad(-70.0), deg_to_rad(62.0))
	rotation.y = _yaw
	camera_pivot.rotation.x = _pitch


func _physics_process(raw_delta: float) -> void:
	if not is_local_player():
		global_position = global_position.lerp(_remote_target_pos, 1.0 - exp(-14.0 * raw_delta))
		rotation.y = lerp_angle(rotation.y, _remote_target_yaw, 1.0 - exp(-14.0 * raw_delta))
		if boost_particles != null:
			boost_particles.emitting = is_boosting
		return

	camera_trauma = maxf(0.0, camera_trauma - raw_delta * 2.4)
	if _hit_stop_timer > 0.0:
		_hit_stop_timer = maxf(0.0, _hit_stop_timer - raw_delta)
	var delta: float = raw_delta * _hit_stop_scale if _hit_stop_timer > 0.0 else raw_delta

	_update_hook_rays()

	var input_vec := Input.get_vector("move_left", "move_right", "move_forward", "move_back")
	var forward_flat := -global_transform.basis.z
	forward_flat.y = 0.0
	forward_flat = forward_flat.normalized()
	var right_flat := global_transform.basis.x
	right_flat.y = 0.0
	right_flat = right_flat.normalized()
	var move_dir := (right_flat * input_vec.x - forward_flat * input_vec.y).normalized()

	if is_titan_form():
		return

	var any_hook := left_hook_active or right_hook_active
	var holding_space := Input.is_action_pressed("jump")
	is_jetpack_firing = holding_space and gas > 0.4
	var boost_pressed := Input.is_action_pressed("boost")
	is_boosting = (boost_pressed or is_jetpack_firing) and gas > 0.4

	_update_kasirga_kinetics(delta)

	if _slash_timer > 0.0:
		_slash_timer = maxf(0.0, _slash_timer - delta)
		var elapsed: float = _combo_duration - _slash_timer
		var allow_cancel: bool = _combo_queued and elapsed >= _combo_duration * 0.72
		if _slash_timer <= 0.0 or allow_cancel:
			var completed: int = _combo_step
			var was_queued: bool = _combo_queued
			_combo_queued = false
			_slash_timer = 0.0
			_combo_step = 0
			if was_queued:
				var next_step: int = 2 if completed == 1 else (3 if completed == 2 else 1)
				_start_combo_hit(next_step)
			else:
				_combo_last_completed = 0 if completed == 3 else completed
				_combo_window_timer = 0.0 if completed == 3 else _COMBO_WINDOW_SEC
		is_slashing = _combo_step > 0
		slash_hitbox.monitoring = is_slashing
	else:
		if _combo_window_timer > 0.0:
			_combo_window_timer = maxf(0.0, _combo_window_timer - delta)
			if _combo_window_timer <= 0.0:
				_combo_last_completed = 0
		is_slashing = false
		slash_hitbox.monitoring = false

	if _jump_anim_timer > 0.0:
		_jump_anim_timer = maxf(0.0, _jump_anim_timer - delta)

	if _land_anim_timer > 0.0:
		_land_anim_timer = maxf(0.0, _land_anim_timer - delta)

	if _draw_timer > 0.0:
		_draw_timer = maxf(0.0, _draw_timer - delta)
		is_drawing_blades = _draw_timer > 0.0
		# Animasyonun tam ortasında (eller kın ağzına ulaştığında) kılıçları görünür/gizli yap
		var swap_time: float = _draw_duration * (0.58 if _draw_target_state else 0.42)
		if not _draw_swapped and _draw_timer <= swap_time:
			_draw_swapped = true
			blades_drawn = _draw_target_state
	else:
		is_drawing_blades = false

	if not is_on_floor():
		_fall_speed_peak = maxf(_fall_speed_peak, -velocity.y)

	if is_on_floor() and not any_hook and not is_boosting and not is_jetpack_firing:
		_apply_ground_movement(move_dir, delta)
		gas = min(max_gas, gas + gas_ground_refill_rate * delta)
	else:
		if is_jetpack_firing:
			if is_on_floor() and velocity.y < 5.4:
				velocity.y = 5.4
				_jump_anim_timer = 0.28
			else:
				velocity.y += (jetpack_thrust_accel + gravity * 0.45) * delta
			velocity.y = minf(velocity.y, jetpack_max_ascend_speed)
			gas = maxf(0.0, gas - jetpack_gas_burn_rate * delta)
		_apply_air_and_odm_physics(move_dir, delta)
		if is_boosting and not is_jetpack_firing:
			gas = max(0.0, gas - gas_burn_rate * delta)
		elif is_on_floor() and not is_jetpack_firing:
			gas = min(max_gas, gas + gas_ground_refill_rate * delta)
		elif not is_jetpack_firing:
			gas = min(max_gas, gas + gas_air_refill_rate * delta)

	if boost_particles != null:
		var emit_active: bool = is_boosting or is_jetpack_firing or kasirga_phase == "ACCEL" or kasirga_phase == "OVERDRIVE"
		boost_particles.emitting = emit_active
		boost_particles.speed_scale = 1.0 + kasirga_torque * 1.45 + (0.65 if is_jetpack_firing else 0.0)

	move_and_slide()

	# Engel çarpışmasında Kasırga için güvenli iptal/çıkış
	if is_on_wall() and (kasirga_holding or kasirga_phase == "OVERDRIVE"):
		_safe_cancel_kasirga("obstacle")

	# Yere sert inişte kısa çömelme/darbe emme animasyonu tetikle
	var now_on_floor: bool = is_on_floor()
	if now_on_floor and not _was_on_floor and _fall_speed_peak > 4.2 and not any_hook:
		_land_duration = clampf(_fall_speed_peak * 0.016, 0.16, 0.30)
		_land_anim_timer = _land_duration
	if now_on_floor:
		_fall_speed_peak = 0.0
	_was_on_floor = now_on_floor

	_update_camera_fov(raw_delta)
	_update_camera_trauma(raw_delta)
	_update_animation_state()

	if NetworkManager.is_online():
		_net_sync_timer += delta
		if _net_sync_timer >= 0.05:
			_net_sync_timer = 0.0
			_rpc_sync_state.rpc(
				global_position,
				rotation.y,
				velocity,
				left_hook_active,
				right_hook_active,
				left_hook_point,
				right_hook_point,
				is_boosting,
				is_slashing,
				int(current_state)
			)


@rpc("authority", "unreliable_ordered")
func _rpc_sync_state(
	pos: Vector3,
	yaw: float,
	vel: Vector3,
	l_active: bool,
	r_active: bool,
	l_point: Vector3,
	r_point: Vector3,
	boosting: bool,
	slashing: bool,
	state_idx: int
) -> void:
	_remote_target_pos = pos
	_remote_target_yaw = yaw
	velocity = vel
	left_hook_active = l_active
	right_hook_active = r_active
	left_hook_point = l_point
	right_hook_point = r_point
	is_boosting = boosting
	is_slashing = slashing
	current_state = clampi(state_idx, 0, 10) as AnimState


func _apply_ground_movement(move_dir: Vector3, delta: float) -> void:
	var target_vel := move_dir * run_speed
	var horiz := Vector3(velocity.x, 0.0, velocity.z)
	if move_dir.length_squared() > 0.01:
		horiz = horiz.move_toward(target_vel, ground_accel * delta)
	else:
		horiz = horiz.move_toward(Vector3.ZERO, ground_decel * delta)
	velocity.x = horiz.x
	velocity.z = horiz.z
	if velocity.y < 0.0:
		velocity.y = -0.1


func _apply_air_and_odm_physics(move_dir: Vector3, delta: float) -> void:
	# Yerçekimi (kanca çekişi varken biraz yumuşatılmış hissiyat)
	var gravity_scale := 0.55 if (left_hook_active and right_hook_active) else (0.78 if (left_hook_active or right_hook_active) else 1.0)
	velocity.y -= gravity * gravity_scale * delta

	# Momentum koruyan hafif hava sürtünmesi ve WASD hava düzeltmesi
	velocity *= max(0.0, 1.0 - air_drag * delta)
	if move_dir.length_squared() > 0.01:
		velocity += move_dir * air_control_accel * delta

	# Kanca çekiş fiziği
	if left_hook_active and right_hook_active:
		# ÇİFT KANCA: İki noktanın tam ortasına çekil!
		var midpoint := (left_hook_point + right_hook_point) * 0.5
		var to_mid := midpoint - global_position
		var dist_mid := to_mid.length()
		if dist_mid > 0.5:
			var pull_dir := to_mid / dist_mid
			velocity += pull_dir * dual_pull_accel * delta
			# Orta noktaya hizalanırken yan salınımı hafif sönümle
			var along := pull_dir * velocity.dot(pull_dir)
			var lateral := velocity - along
			velocity = along + lateral * max(0.0, 1.0 - 2.2 * delta)
		_apply_rope_tension(left_hook_point, true, delta)
		_apply_rope_tension(right_hook_point, false, delta)
	elif left_hook_active:
		_apply_single_hook_pull(left_hook_point, true, delta)
	elif right_hook_active:
		_apply_single_hook_pull(right_hook_point, false, delta)

	# Gaz Boost: aktif kanca varsa hedef yönüne, yoksa kamera bakış yönüne hızlandır
	if is_boosting:
		var boost_dir := _get_boost_direction()
		velocity += boost_dir * gas_boost_accel * delta
		if velocity.length() > max_boost_speed:
			velocity = velocity.normalized() * max_boost_speed


func _apply_single_hook_pull(anchor: Vector3, is_left: bool, delta: float) -> void:
	var to_anchor := anchor - global_position
	var dist := to_anchor.length()
	if dist > 0.5:
		var pull_dir := to_anchor / dist
		velocity += pull_dir * single_pull_accel * delta
	_apply_rope_tension(anchor, is_left, delta)


func _apply_rope_tension(anchor: Vector3, is_left: bool, delta: float) -> void:
	var rope_len := left_rope_length if is_left else right_rope_length
	if is_boosting:
		rope_len = max(3.5, rope_len - reel_in_speed * delta)
	else:
		rope_len = max(3.5, rope_len - (reel_in_speed * 0.25) * delta)

	if is_left:
		left_rope_length = rope_len
	else:
		right_rope_length = rope_len

	var from_anchor := global_position - anchor
	var dist := from_anchor.length()
	if dist > rope_len and dist > 0.001:
		var radial_dir := from_anchor / dist
		var outward_speed := velocity.dot(radial_dir)
		if outward_speed > 0.0:
			# Momentum koruyan sarkaç / salınım kısıtı: yalnızca dışa açılan hızı kes
			velocity -= radial_dir * outward_speed


func _get_boost_direction() -> Vector3:
	var cam_forward := -camera.global_transform.basis.z.normalized()
	if left_hook_active and right_hook_active:
		var midpoint := (left_hook_point + right_hook_point) * 0.5
		var to_mid := (midpoint - global_position).normalized()
		return (to_mid * 0.72 + cam_forward * 0.28).normalized()
	if left_hook_active:
		var to_left := (left_hook_point - global_position).normalized()
		return (to_left * 0.55 + cam_forward * 0.45).normalized()
	if right_hook_active:
		var to_right := (right_hook_point - global_position).normalized()
		return (to_right * 0.55 + cam_forward * 0.45).normalized()
	return cam_forward


func _update_hook_rays() -> void:
	if camera == null:
		return

	var cam_origin := camera.global_position
	var cam_forward := -camera.global_transform.basis.z.normalized()
	var aim_target := cam_origin + cam_forward * max_hook_distance

	# Sol ve sağ RayCast3D düğümlerini kameranın nişangah noktasına yönelt
	var left_origin := left_hook_ray.global_position
	var right_origin := right_hook_ray.global_position

	left_hook_ray.target_position = left_hook_ray.to_local(aim_target - camera.global_transform.basis.x * 0.35)
	right_hook_ray.target_position = right_hook_ray.to_local(aim_target + camera.global_transform.basis.x * 0.35)

	left_hook_ray.force_raycast_update()
	right_hook_ray.force_raycast_update()

	left_can_hook = left_hook_ray.is_colliding() and left_origin.distance_to(left_hook_ray.get_collision_point()) <= max_hook_distance
	right_can_hook = right_hook_ray.is_colliding() and right_origin.distance_to(right_hook_ray.get_collision_point()) <= max_hook_distance


func _try_attach_hook(is_left: bool) -> void:
	_update_hook_rays()
	var ray := left_hook_ray if is_left else right_hook_ray
	if ray.is_colliding():
		var hit_point := ray.get_collision_point()
		var dist := global_position.distance_to(hit_point)
		if is_left:
			left_hook_active = true
			left_hook_point = hit_point
			left_rope_length = dist
		else:
			right_hook_active = true
			right_hook_point = hit_point
			right_rope_length = dist
	else:
		# Merkez nişangahı hafif kaydırarak yedek deneme (oyun hissi için)
		if is_left and right_hook_ray.is_colliding():
			var fallback_hit := right_hook_ray.get_collision_point()
			left_hook_active = true
			left_hook_point = fallback_hit
			left_rope_length = global_position.distance_to(fallback_hit)
		elif not is_left and left_hook_ray.is_colliding():
			var fallback_hit := left_hook_ray.get_collision_point()
			right_hook_active = true
			right_hook_point = fallback_hit
			right_rope_length = global_position.distance_to(fallback_hit)


func toggle_blades() -> void:
	if is_slashing or is_drawing_blades:
		return
	_draw_target_state = not blades_drawn
	_draw_swapped = false
	_draw_timer = _draw_duration
	is_drawing_blades = true
	var msg: String = "Bıçaklar çekiliyor..." if _draw_target_state else "Bıçaklar kına konuluyor..."
	feedback_message.emit(msg, _draw_target_state)


func are_blades_drawn() -> bool:
	return blades_drawn


func get_draw_progress() -> float:
	if _draw_duration <= 0.001 or not is_drawing_blades:
		return 0.0
	return clampf(1.0 - (_draw_timer / _draw_duration), 0.0, 1.0)


func get_draw_target_state() -> bool:
	return _draw_target_state


func get_land_progress() -> float:
	if _land_duration <= 0.001 or _land_anim_timer <= 0.0:
		return 0.0
	return clampf(1.0 - (_land_anim_timer / _land_duration), 0.0, 1.0)


func _start_combo_hit(step: int) -> void:
	if not blades_drawn:
		blades_drawn = true
		_draw_target_state = true
		_draw_swapped = true
		_draw_timer = 0.0
		is_drawing_blades = false
	_combo_step = clampi(step, 1, 3)
	_combo_duration = 0.42 if _combo_step == 1 else (0.46 if _combo_step == 2 else 0.62)
	_slash_timer = _combo_duration
	_combo_queued = false
	_combo_window_timer = 0.0
	is_slashing = true
	slash_hitbox.monitoring = true
	var lunge_strength: float = 9.5 if _combo_step == 1 else (11.2 if _combo_step == 2 else 15.8)
	var lunge_dir: Vector3 = -camera.global_transform.basis.z.normalized()
	velocity += lunge_dir * lunge_strength
	if _combo_step >= 2:
		velocity.y = maxf(velocity.y, 4.8 if _combo_step == 2 else 5.6)
	if velocity.length() > max_boost_speed:
		velocity = velocity.normalized() * max_boost_speed
	var hit_label: String = "Çapraz Çift Kesim (1/3)" if _combo_step == 1 else ("Ters Yükselen Kesim (2/3)" if _combo_step == 2 else "Levi Kasırga Bitirici (3/3)")
	feedback_message.emit(hit_label, true)
	_check_titan_joint_slash(_combo_step)


func _check_titan_joint_slash(step: int) -> void:
	var best_titan: Node = null
	var best_zone: String = ""
	var best_dist: float = 5.2 + (1.2 if step == 3 else 0.0)
	for t in get_tree().get_nodes_in_group("titan"):
		if not t.has_method("get_joint_world_positions") or bool(t.get("is_defeated")):
			continue
		var joints: Dictionary = t.call("get_joint_world_positions")
		for zone in joints.keys():
			var jp: Vector3 = joints[zone]
			var d: float = global_position.distance_to(jp)
			if d < best_dist:
				best_dist = d
				best_titan = t
				best_zone = str(zone)
	if best_titan != null:
		var ang: float = -32.0 if step == 1 else (32.0 if step == 2 else -14.0)
		var blade_tangent: Vector3 = velocity.normalized() if velocity.length_squared() > 0.25 else (-camera.global_transform.basis.z + camera.global_transform.basis.x * 0.45).normalized()
		var hit_normal: Vector3 = (global_position - best_titan.global_position).normalized()
		if hit_normal.length_squared() < 0.01:
			hit_normal = Vector3.BACK
		if best_titan.has_method("hit_joint_directional"):
			best_titan.call("hit_joint_directional", best_zone, ang, blade_tangent, hit_normal, step == 3 and best_zone == "nape")
		elif best_titan.has_method("hit_joint"):
			best_titan.call("hit_joint", best_zone, ang)
		add_camera_trauma(0.32 if step == 3 else 0.16)
		trigger_hit_stop(0.055 if step == 3 else 0.032, 0.14)


func _update_kasirga_kinetics(delta: float) -> void:
	kasirga_shock_pulse = false
	if kasirga_holding and gas <= 0.1:
		_safe_cancel_kasirga("gas_empty")
		return

	if kasirga_holding:
		kasirga_hold_time += delta
		var t: float = kasirga_hold_time
		var gas_burn: float = 11.0
		if t < KASIRGA_WINDUP_END:
			var u: float = t / KASIRGA_WINDUP_END
			var e: float = u * u * (3.0 - 2.0 * u)
			kasirga_phase = "WINDUP"
			kasirga_torque = lerpf(0.08, 0.34, e)
			kasirga_angular_speed_deg = lerpf(140.0, 260.0, e)
			speed_line_intensity = lerpf(0.05, 0.22, e)
			gas_burn = 11.0
		elif t < KASIRGA_ACCEL_END:
			var u: float = (t - KASIRGA_WINDUP_END) / (KASIRGA_ACCEL_END - KASIRGA_WINDUP_END)
			var e: float = 1.0 - exp(-3.4 * u) * (1.0 - u * 0.25)
			kasirga_phase = "ACCEL"
			kasirga_torque = lerpf(0.34, 0.84, e)
			kasirga_angular_speed_deg = lerpf(260.0, 760.0, e)
			speed_line_intensity = lerpf(0.22, 0.72, e)
			gas_burn = lerpf(11.0, 21.0, e)
		else:
			var over: float = clampf((t - KASIRGA_ACCEL_END) / 0.85, 0.0, 1.0)
			var e: float = 1.0 - exp(-2.8 * over)
			kasirga_phase = "OVERDRIVE"
			kasirga_torque = lerpf(0.84, 1.0, e)
			kasirga_angular_speed_deg = lerpf(760.0, 1280.0, e)
			speed_line_intensity = lerpf(0.72, 1.0, e)
			gas_burn = 30.0
			if not _kasirga_was_overdrive:
				kasirga_shock_pulse = true
				_kasirga_shock_timer = 0.0
				add_camera_trauma(0.28)
				feedback_message.emit("KASIRGA OVERDRIVE!", true)
			else:
				_kasirga_shock_timer += delta
				if _kasirga_shock_timer >= 0.42:
					_kasirga_shock_timer = 0.0
					kasirga_shock_pulse = true
		_kasirga_was_overdrive = (kasirga_phase == "OVERDRIVE")
		kasirga_inertia_deg = kasirga_angular_speed_deg * 0.72
		gas = maxf(0.0, gas - gas_burn * delta)
		is_slashing = true
		slash_hitbox.monitoring = true
		var fwd: Vector3 = -camera.global_transform.basis.z.normalized()
		var accel: float = lerpf(6.0, 42.0, kasirga_torque)
		velocity += fwd * accel * delta
		if velocity.length() > max_boost_speed:
			velocity = velocity.normalized() * max_boost_speed
		_check_titan_joint_slash(3)
	else:
		_kasirga_was_overdrive = false
		_kasirga_shock_timer = 0.0
		kasirga_hold_time = maxf(0.0, kasirga_hold_time - delta * 2.8)
		kasirga_inertia_deg *= exp(-2.35 * delta)
		kasirga_torque *= exp(-3.1 * delta)
		speed_line_intensity *= exp(-4.2 * delta)
		if absf(kasirga_inertia_deg) >= 22.0:
			kasirga_phase = "DECAY"
			kasirga_angular_speed_deg = kasirga_inertia_deg
		else:
			kasirga_phase = "IDLE"
			kasirga_inertia_deg = 0.0
			kasirga_angular_speed_deg = 0.0


func _safe_cancel_kasirga(reason: String) -> void:
	kasirga_holding = false
	kasirga_hold_time = 0.0
	_kasirga_was_overdrive = false
	if reason == "obstacle":
		kasirga_inertia_deg *= 0.22
		kasirga_torque *= 0.25
		speed_line_intensity *= 0.2
		add_camera_trauma(0.42)
		feedback_message.emit("Engel teması — Kasırga güvenle durduruldu", false)
	else:
		feedback_message.emit("Gaz tükendi — Kasırga sönümleniyor", false)
	kasirga_phase = "DECAY" if absf(kasirga_inertia_deg) >= 22.0 else "IDLE"


func trigger_hit_stop(duration_sec: float = 0.06, time_scale_val: float = 0.14) -> void:
	_hit_stop_timer = maxf(_hit_stop_timer, duration_sec)
	_hit_stop_scale = clampf(time_scale_val, 0.05, 0.6)


func add_camera_trauma(amount: float) -> void:
	camera_trauma = clampf(camera_trauma + amount, 0.0, 1.0)


func get_kasirga_phase() -> String:
	return kasirga_phase


func get_kasirga_torque() -> float:
	return kasirga_torque


func get_speed_line_intensity() -> float:
	return speed_line_intensity


func trigger_combo_attack() -> void:
	if _combo_step > 0:
		var prog: float = get_combo_progress()
		if (prog >= 0.18 and _combo_step < 3) or (prog >= 0.68 and _combo_step == 3):
			_combo_queued = true
		return
	var next_step: int = 2 if (_combo_window_timer > 0.0 and _combo_last_completed == 1) else (3 if (_combo_window_timer > 0.0 and _combo_last_completed == 2) else 1)
	_start_combo_hit(next_step)


func trigger_slash() -> void:
	_start_combo_hit(3)


func get_combo_step() -> int:
	if _combo_step > 0:
		return _combo_step
	if _combo_window_timer > 0.0:
		return _combo_last_completed
	return 0


func get_combo_progress() -> float:
	if _combo_step <= 0 or _combo_duration <= 0.001:
		return 0.0
	return clampf(1.0 - (_slash_timer / _combo_duration), 0.0, 1.0)


func _update_camera_fov(delta: float) -> void:
	var speed := velocity.length()
	var t := clampf(speed / fov_max_speed_ref, 0.0, 1.0)
	var base_target := lerpf(min_fov, max_fov, t)
	var kasirga_fov := lerpf(KASIRGA_MIN_FOV, KASIRGA_MAX_FOV, clampf(kasirga_torque, 0.0, 1.0))
	var target_fov := maxf(base_target, kasirga_fov) if kasirga_phase != "IDLE" else base_target
	camera.fov = lerpf(camera.fov, target_fov, 1.0 - exp(-fov_lerp_speed * delta))


func _update_camera_trauma(_delta: float) -> void:
	if camera == null:
		return
	var shake := camera_trauma * camera_trauma
	camera.h_offset = (randf() - 0.5) * shake * 0.24
	camera.v_offset = (randf() - 0.5) * shake * 0.20


func _update_animation_state() -> void:
	if kasirga_phase == "WINDUP" or kasirga_phase == "ACCEL" or kasirga_phase == "OVERDRIVE":
		current_state = AnimState.SPIN_SLASH
	elif is_slashing:
		if _combo_step == 1:
			current_state = AnimState.COMBO_1
		elif _combo_step == 2:
			current_state = AnimState.COMBO_2
		elif _combo_step == 3:
			current_state = AnimState.COMBO_3
		else:
			current_state = AnimState.SPIN_SLASH
	elif is_drawing_blades:
		current_state = AnimState.DRAW_BLADES
	elif left_hook_active or right_hook_active:
		current_state = AnimState.GRAPPLE_PULL
	elif _jump_anim_timer > 0.0 and not is_on_floor():
		current_state = AnimState.JUMP
	elif not is_on_floor():
		current_state = AnimState.AIR_GLIDE
	elif _land_anim_timer > 0.0:
		current_state = AnimState.LAND
	elif Vector2(velocity.x, velocity.z).length() > 0.75:
		current_state = AnimState.RUN
	else:
		current_state = AnimState.IDLE

	_emit_state_if_changed()


func _emit_state_if_changed() -> void:
	var sname := get_state_name()
	if sname != _last_state_name:
		_last_state_name = sname
		state_changed.emit(sname)


func get_state_name() -> String:
	if _transform_manager != null and is_instance_valid(_transform_manager):
		var t_phase: String = str(_transform_manager.get("phase"))
		if t_phase == "BITE_HAND" or t_phase == "HIT_STOP":
			return "BITE_HAND"
	match current_state:
		AnimState.IDLE:
			return "IDLE"
		AnimState.RUN:
			return "RUN"
		AnimState.JUMP:
			return "JUMP"
		AnimState.LAND:
			return "LAND"
		AnimState.AIR_GLIDE:
			return "AIR_GLIDE"
		AnimState.GRAPPLE_PULL:
			return "GRAPPLE_PULL"
		AnimState.DRAW_BLADES:
			return "DRAW_BLADES" if _draw_target_state else "SHEATHE_BLADES"
		AnimState.COMBO_1:
			return "COMBO_1"
		AnimState.COMBO_2:
			return "COMBO_2"
		AnimState.COMBO_3:
			return "COMBO_3"
		AnimState.SPIN_SLASH:
			return "SPIN_SLASH"
	return "IDLE"


func is_titan_form() -> bool:
	if _transform_manager != null and is_instance_valid(_transform_manager):
		return bool(_transform_manager.get("is_titan_form"))
	return false


func is_jetpack_active() -> bool:
	return is_jetpack_firing


func get_transform_flash_alpha() -> float:
	if _transform_manager != null and is_instance_valid(_transform_manager):
		return float(_transform_manager.call("get_flash_alpha"))
	return 0.0


func get_titan_hud_state() -> Dictionary:
	if _transform_manager != null and is_instance_valid(_transform_manager):
		var active_t: Node = _transform_manager.call("get_active_titan") as Node
		if active_t != null and active_t.has_method("get_skill_state_summary"):
			return active_t.call("get_skill_state_summary")
	return {}


func get_speed() -> float:
	return velocity.length()


func register_nape_kill(impact_speed: float) -> void:
	kills += 1
	kills_changed.emit(kills)
	feedback_message.emit("ENSE KESİLDİ! (%.1f m/s)" % impact_speed, true)


func notify_low_speed_hit(impact_speed: float) -> void:
	feedback_message.emit("HIZ YETERSİZ! En az %.0f m/s gerekli (%.1f m/s)" % [min_nape_slash_speed, impact_speed], false)


func _load_custom_player_model() -> void:
	var placeholder: Node = model_pivot.get_node_or_null("PlaceholderRig")
	var old_proc: Node = model_pivot.get_node_or_null("ProceduralRig")
	if old_proc != null:
		old_proc.queue_free()

	var player_path: String = CUSTOM_ASSETS.PLAYER_MODEL_PATH
	var has_custom_player: bool = false
	var use_proc_rig: bool = bool(CUSTOM_ASSETS.USE_PROCEDURAL_RIG_MODELS)

	if not use_proc_rig and not player_path.is_empty():
		var custom_player: Node3D = CUSTOM_ASSETS.instantiate_model(
			player_path,
			1.0,
			"CustomModel"
		)
		if custom_player != null:
			# Ana karakteri AABB üzerinden tam 1.75 m boya ölçekle ve ayaklarını y = 0.0 zeminine oturt
			CUSTOM_ASSETS.fit_model_to_height(
				custom_player,
				CUSTOM_ASSETS.PLAYER_TARGET_HEIGHT,
				CUSTOM_ASSETS.PLAYER_MODEL_SCALE,
				CUSTOM_ASSETS.PLAYER_MODEL_FACING_OFFSET_DEG
			)
			TITAN_MATERIALS.apply_player_fallback_materials(custom_player)
			has_custom_player = true
			model_pivot.add_child(custom_player)

	if not has_custom_player:
		# Yerleşik 32 eklemli rig ve elde parlayan çift ODM bıçağı HER ZAMAN görünür kurulur
		var proc_rig: Node3D = RIG_BUILDER.build_scout_rig(false)
		model_pivot.add_child(proc_rig)

	if placeholder != null:
		# Prosedürel rig veya özel model aktifken eski basit PlaceholderRig'i gizle
		placeholder.visible = false

	if has_custom_player:
		_load_custom_gear_parts()


func _hide_placeholder_gear_nodes(placeholder: Node) -> void:
	for rel_path in [
		"Torso/ScabbardLeft",
		"Torso/ScabbardRight",
		"LeftArm/LeftBlade",
		"RightArm/RightBlade",
	]:
		var part := placeholder.get_node_or_null(rel_path)
		if part is Node3D:
			part.visible = false


func _load_custom_gear_parts() -> void:
	var parts: Array = CUSTOM_ASSETS.GEAR_PARTS
	if parts.is_empty():
		return

	var gear_root := Node3D.new()
	gear_root.name = "CustomGear"
	model_pivot.add_child(gear_root)

	for i in range(parts.size()):
		var entry: Dictionary = parts[i]
		var path: String = str(entry.get("path", ""))
		var part_name: String = str(entry.get("name", "GearPart_%d" % i))
		var slot: String = str(entry.get("slot", "origin"))
		var part_scale: float = float(entry.get("scale", 1.0))
		var offset: Vector3 = entry.get("offset", Vector3.ZERO)
		var rot_deg: Vector3 = entry.get("rot_deg", Vector3.ZERO)

		match slot:
			"scabbards_pair":
				_attach_gear_copy(gear_root, path, part_scale, part_name + "_L", slot, Vector3(-0.30, 0.84, 0.14) + Vector3(-offset.x, offset.y, offset.z), rot_deg)
				_attach_gear_copy(gear_root, path, part_scale, part_name + "_R", slot, Vector3(0.30, 0.84, 0.14) + offset, rot_deg)
			"both_hands":
				var blade_rot: Vector3 = rot_deg if rot_deg != Vector3.ZERO else Vector3(-16.0, 0.0, 0.0)
				_attach_gear_copy(gear_root, path, part_scale, part_name + "_L", slot, Vector3(-0.36, 0.88, -0.32) + Vector3(-offset.x, offset.y, offset.z), blade_rot)
				_attach_gear_copy(gear_root, path, part_scale, part_name + "_R", slot, Vector3(0.36, 0.88, -0.32) + offset, blade_rot)
			"waist_back":
				_attach_gear_copy(gear_root, path, part_scale, part_name, slot, Vector3(0.0, 0.94, 0.22) + offset, rot_deg)
			"hand_left":
				_attach_gear_copy(gear_root, path, part_scale, part_name, slot, Vector3(-0.36, 0.88, -0.32) + offset, rot_deg)
			"hand_right":
				_attach_gear_copy(gear_root, path, part_scale, part_name, slot, Vector3(0.36, 0.88, -0.32) + offset, rot_deg)
			_:
				_attach_gear_copy(gear_root, path, part_scale, part_name, slot, Vector3(0.0, 0.95, 0.20) + offset, rot_deg)


func _attach_gear_copy(
	parent: Node3D,
	model_path: String,
	scale_val: float,
	node_name: String,
	slot: String,
	pos: Vector3,
	rot_deg: Vector3
) -> void:
	var inst: Node3D = CUSTOM_ASSETS.instantiate_model(model_path, 1.0, node_name + "_Mesh")
	if inst == null:
		return

	# Devasa .obj / .fbx teçhizat parçalarını 1.75m karaktere göre otomatik ölçekle ve merkezle
	var wrapper := Node3D.new()
	wrapper.name = node_name
	wrapper.position = pos
	wrapper.rotation_degrees = rot_deg
	if slot == "both_hands" or slot == "hand_left" or slot == "hand_right":
		wrapper.set_meta("is_hand_blade", true)
	CUSTOM_ASSETS.fit_gear_to_player(inst, CUSTOM_ASSETS.PLAYER_TARGET_HEIGHT, node_name, slot, scale_val)
	TITAN_MATERIALS.apply_odm_gear_materials(inst, node_name, slot)
	wrapper.add_child(inst)
	parent.add_child(wrapper)


func _capture_mouse() -> void:
	_mouse_unlock_requested = false
	Input.set_mouse_mode(Input.MOUSE_MODE_CAPTURED)


func _is_mouse_captured() -> bool:
	return Input.mouse_mode == Input.MOUSE_MODE_CAPTURED


func is_mouse_unlocked() -> bool:
	return not _is_mouse_captured()
