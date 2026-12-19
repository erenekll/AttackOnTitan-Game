extends MeshInstance3D
## ImmediateMesh ile dinamik çift ODM kanca halatı çizici.
## Player altındaki RopeRenderer (MeshInstance3D) düğümüne eklenir.

@export var left_anchor_offset: Vector3 = Vector3(-0.42, 0.96, 0.14)
@export var right_anchor_offset: Vector3 = Vector3(0.42, 0.96, 0.14)
@export var cable_half_width: float = 0.028
@export var cable_color: Color = Color(0.86, 0.90, 0.94, 1.0)
@export var dual_hook_highlight_color: Color = Color(0.32, 0.85, 0.65, 1.0)
@export var overdrive_cable_color: Color = Color(0.55, 0.98, 0.88, 1.0)

var _immediate_mesh: ImmediateMesh
var _material: StandardMaterial3D
var _player: CharacterBody3D
var _model_pivot: Node3D
var _prev_left_active: bool = false
var _prev_right_active: bool = false
var _spark_pool: Array[CPUParticles3D] = []
var _next_spark_idx: int = 0
const _MAX_SPARK_BURSTS: int = 4


func _ready() -> void:
	top_level = true
	global_transform = Transform3D.IDENTITY

	_immediate_mesh = ImmediateMesh.new()
	mesh = _immediate_mesh

	_material = StandardMaterial3D.new()
	_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_material.albedo_color = cable_color
	_material.cull_mode = BaseMaterial3D.CULL_DISABLED
	_material.no_depth_test = false
	material_override = _material

	_player = get_parent() as CharacterBody3D
	if _player != null:
		_model_pivot = _player.get_node_or_null("ModelPivot") as Node3D

	_build_hook_spark_pool()


func _build_hook_spark_pool() -> void:
	var spark_mesh := BoxMesh.new()
	spark_mesh.size = Vector3(0.06, 0.06, 0.22)
	var spark_mat := StandardMaterial3D.new()
	spark_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	spark_mat.albedo_color = Color(1.0, 0.82, 0.42)
	spark_mat.emission_enabled = true
	spark_mat.emission = Color(1.0, 0.72, 0.28)
	spark_mat.emission_energy_multiplier = 2.4
	spark_mesh.material = spark_mat

	for i in range(_MAX_SPARK_BURSTS):
		var p := CPUParticles3D.new()
		p.name = "HookSparkPool_%d" % i
		p.top_level = true
		p.one_shot = true
		p.explosiveness = 0.94
		p.amount = 14
		p.lifetime = 0.36
		p.spread = 82.0
		p.initial_velocity_min = 4.0
		p.initial_velocity_max = 11.5
		p.gravity = Vector3(0.0, -18.0, 0.0)
		p.mesh = spark_mesh
		p.emitting = false
		add_child(p)
		_spark_pool.append(p)


func _emit_anchor_sparks(world_pos: Vector3, normal_dir: Vector3) -> void:
	if _spark_pool.is_empty():
		return
	var p: CPUParticles3D = _spark_pool[_next_spark_idx]
	_next_spark_idx = (_next_spark_idx + 1) % _spark_pool.size()
	p.global_position = world_pos
	p.direction = normal_dir.normalized() if normal_dir.length_squared() > 0.01 else Vector3.UP
	p.restart()
	p.emitting = true


func _process(_delta: float) -> void:
	_immediate_mesh.clear_surfaces()
	if _player == null or _model_pivot == null:
		return

	var draw_left: bool = bool(_player.get("left_hook_active"))
	var draw_right: bool = bool(_player.get("right_hook_active"))
	var kasirga_torque: float = float(_player.get("kasirga_torque")) if _player.get("kasirga_torque") != null else 0.0

	if draw_left and not _prev_left_active:
		var pt_l: Vector3 = _player.get("left_hook_point")
		_emit_anchor_sparks(pt_l, _player.global_position - pt_l)
	if draw_right and not _prev_right_active:
		var pt_r: Vector3 = _player.get("right_hook_point")
		_emit_anchor_sparks(pt_r, _player.global_position - pt_r)
	_prev_left_active = draw_left
	_prev_right_active = draw_right

	if not draw_left and not draw_right:
		return

	var base_color: Color = dual_hook_highlight_color if (draw_left and draw_right) else cable_color
	_material.albedo_color = base_color.lerp(overdrive_cable_color, clampf(kasirga_torque, 0.0, 1.0))
	var width_mult: float = 1.0 + clampf(kasirga_torque * 0.65, 0.0, 0.65)
	_immediate_mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLES, _material)

	if draw_left:
		var start_l: Vector3 = _model_pivot.global_transform * left_anchor_offset
		var end_l: Vector3 = _player.get("left_hook_point")
		_emit_cable_ribbon(start_l, end_l, cable_half_width * width_mult)

	if draw_right:
		var start_r: Vector3 = _model_pivot.global_transform * right_anchor_offset
		var end_r: Vector3 = _player.get("right_hook_point")
		_emit_cable_ribbon(start_r, end_r, cable_half_width * width_mult)

	_immediate_mesh.surface_end()


func _emit_cable_ribbon(start_pos: Vector3, end_pos: Vector3, half_w: float) -> void:
	var dir := end_pos - start_pos
	var length := dir.length()
	if length < 0.05:
		return
	var forward := dir / length
	var ref_up := Vector3.UP if absf(forward.dot(Vector3.UP)) < 0.95 else Vector3.RIGHT
	var side := forward.cross(ref_up).normalized() * half_w
	var up := side.cross(forward).normalized() * half_w

	# İki dik şerit (her kamera açısından kalın ve net görünür)
	_emit_quad(start_pos - side, start_pos + side, end_pos + side, end_pos - side)
	_emit_quad(start_pos - up, start_pos + up, end_pos + up, end_pos - up)


func _emit_quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3) -> void:
	_immediate_mesh.surface_add_vertex(a)
	_immediate_mesh.surface_add_vertex(b)
	_immediate_mesh.surface_add_vertex(c)

	_immediate_mesh.surface_add_vertex(a)
	_immediate_mesh.surface_add_vertex(c)
	_immediate_mesh.surface_add_vertex(d)
