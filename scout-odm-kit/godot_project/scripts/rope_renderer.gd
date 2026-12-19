extends MeshInstance3D
## ImmediateMesh ile dinamik çift ODM kanca halatı çizici.
## Player altındaki RopeRenderer (MeshInstance3D) düğümüne eklenir.

@export var left_anchor_offset: Vector3 = Vector3(-0.42, 0.96, 0.14)
@export var right_anchor_offset: Vector3 = Vector3(0.42, 0.96, 0.14)
@export var cable_half_width: float = 0.028
@export var cable_color: Color = Color(0.86, 0.90, 0.94, 1.0)
@export var dual_hook_highlight_color: Color = Color(0.32, 0.85, 0.65, 1.0)

var _immediate_mesh: ImmediateMesh
var _material: StandardMaterial3D
var _player: CharacterBody3D
var _model_pivot: Node3D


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


func _process(_delta: float) -> void:
	_immediate_mesh.clear_surfaces()
	if _player == null or _model_pivot == null:
		return

	var draw_left: bool = bool(_player.get("left_hook_active"))
	var draw_right: bool = bool(_player.get("right_hook_active"))
	if not draw_left and not draw_right:
		return

	_material.albedo_color = dual_hook_highlight_color if (draw_left and draw_right) else cable_color
	_immediate_mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLES, _material)

	if draw_left:
		var start_l: Vector3 = _model_pivot.global_transform * left_anchor_offset
		var end_l: Vector3 = _player.get("left_hook_point")
		_emit_cable_ribbon(start_l, end_l)

	if draw_right:
		var start_r: Vector3 = _model_pivot.global_transform * right_anchor_offset
		var end_r: Vector3 = _player.get("right_hook_point")
		_emit_cable_ribbon(start_r, end_r)

	_immediate_mesh.surface_end()


func _emit_cable_ribbon(start_pos: Vector3, end_pos: Vector3) -> void:
	var dir := end_pos - start_pos
	var length := dir.length()
	if length < 0.05:
		return
	var forward := dir / length
	var ref_up := Vector3.UP if absf(forward.dot(Vector3.UP)) < 0.95 else Vector3.RIGHT
	var side := forward.cross(ref_up).normalized() * cable_half_width
	var up := side.cross(forward).normalized() * cable_half_width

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
