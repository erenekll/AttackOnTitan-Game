class_name WorldStreamer
extends Node3D
## Shiganshina esintili, modüler ve FPS korumalı 3D harita oluşturucu (Godot 4.8).
##
## Özellikler:
## 1) 3 Bölge:
##    - Sur İçi: Grid/blok snap kurallı dar sokaklar, ana bulvar ve deterministik ev/kule yerleşimi
##    - Dış Sur: 50m yüksekliğinde, sıfır boşluk / sıfır çakışma ile kapatılmış modüler sur halkası + 4 kapı burcu
##    - Sur Dışı: Ufuk boyunca açık arazi ve seyrek tekrarlayan taş/ağaç/harabe prop'ları
## 2) FPS Koruması:
##    - Oyuncu/kamera konumuna göre chunk streaming (load + hysteresis unload)
##    - Tekrarlayan ev/sur/çatı/prop parçaları için MultiMeshInstance3D (düşük draw call)
##    - Kuyruklu ve zaman dilimli üretim (frame_budget_ms + max_chunks_built_per_frame)
##    - Çarpışma (collision layer 9 = World | Hookable) yalnızca yakın chunk'lara eklenir

const CUSTOM_ASSETS := preload("res://scripts/custom_asset_config.gd")

@export_group("Varlıklar (Opsiyonel Harici Modeller)")
@export var wall_scene: PackedScene
@export var house_scene: PackedScene
@export var prop_scenes: Array[PackedScene] = []
@export var use_placeholder_meshes_when_empty: bool = true

@export_group("Bölge ve Grid Snap Ayarları")
@export var map_seed: int = 1845
@export var chunk_size: float = 96.0
@export var active_chunk_radius: int = 3
@export var unload_margin_chunks: int = 1
@export var wall_radius: float = 240.0
@export var wall_height: float = 50.0
@export var wall_thickness: float = 12.0
@export var wall_segment_length: float = 32.0
@export var block_size: float = 32.0
@export var street_width: float = 16.0
@export var main_boulevard_half_width: float = 16.0
@export var spawn_clear_radius: float = 38.0

@export_group("FPS Koruması ve Frame Bütçesi")
@export var max_chunks_built_per_frame: int = 1
@export var max_chunks_unloaded_per_frame: int = 2
@export var frame_budget_ms: float = 2.5
@export var max_collision_distance_chunks: int = 2

@export_group("Bölge Aç/Kapat (Şimdilik Hepsi Kapalı)")
@export var enable_chunk_streaming: bool = false
@export var enable_houses: bool = false
@export var enable_towers: bool = false
@export var enable_outer_walls: bool = false
@export var enable_outer_horizon_props: bool = false

var _loaded_chunks: Dictionary = {} # Vector2i -> Node3D
var _pending_build_queue: Array[Vector2i] = []
var _pending_build_set: Dictionary = {}
var _pending_unload_queue: Array[Vector2i] = []
var _last_center_chunk: Vector2i = Vector2i(99999, 99999)

var _wall_mesh: Mesh
var _house_mesh: Mesh
var _roof_mesh: Mesh
var _tower_mesh: Mesh
var _outer_prop_meshes: Array[Mesh] = []
var _ground_inner_mat: StandardMaterial3D
var _ground_outer_mat: StandardMaterial3D

var _chunks_root: Node3D
var _outer_wall_root: Node3D
var _focus_target: Node3D


func _ready() -> void:
	_chunks_root = Node3D.new()
	_chunks_root.name = "StreamedChunks"
	add_child(_chunks_root)

	_prepare_materials_and_meshes()
	_build_horizon_ground()
	if enable_outer_walls:
		_outer_wall_root = Node3D.new()
		_outer_wall_root.name = "OuterWallRing"
		add_child(_outer_wall_root)
		_build_outer_wall_ring()

	if enable_chunk_streaming and (enable_houses or enable_towers or enable_outer_horizon_props):
		# Başlangıç merkez chunk'larını ilk frame'de hazırla (oyuncu boşluğa düşmesin)
		var start_chunk: Vector2i = _world_to_chunk(Vector3(0.0, 0.0, 14.0))
		_last_center_chunk = start_chunk
		for dz in range(-1, 2):
			for dx in range(-1, 2):
				var cc: Vector2i = start_chunk + Vector2i(dx, dz)
				_build_chunk_node(cc, true)
		_enqueue_visible_chunks(start_chunk)


func _process(_delta: float) -> void:
	if not enable_chunk_streaming or (not enable_houses and not enable_towers and not enable_outer_horizon_props):
		return
	_refresh_focus_target()
	var focus_pos: Vector3 = _focus_target.global_position if _focus_target != null else Vector3.ZERO
	var center_chunk: Vector2i = _world_to_chunk(focus_pos)

	if center_chunk != _last_center_chunk:
		_last_center_chunk = center_chunk
		_enqueue_visible_chunks(center_chunk)
		_enqueue_far_chunks_for_unload(center_chunk)

	_process_streaming_queues()


func get_loaded_chunk_count() -> int:
	return _loaded_chunks.size()


func get_pending_queue_count() -> int:
	return _pending_build_queue.size()


func _refresh_focus_target() -> void:
	if _focus_target != null and is_instance_valid(_focus_target):
		return
	var cam := get_viewport().get_camera_3d()
	if cam != null:
		_focus_target = cam
		return
	_focus_target = get_tree().get_first_node_in_group("player") as Node3D


func _world_to_chunk(pos: Vector3) -> Vector2i:
	return Vector2i(
		int(floor(pos.x / chunk_size)),
		int(floor(pos.z / chunk_size))
	)


func _enqueue_visible_chunks(center: Vector2i) -> void:
	var candidates: Array[Vector2i] = []
	for dz in range(-active_chunk_radius, active_chunk_radius + 1):
		for dx in range(-active_chunk_radius, active_chunk_radius + 1):
			var cc := center + Vector2i(dx, dz)
			if _loaded_chunks.has(cc) or _pending_build_set.has(cc):
				continue
			candidates.append(cc)

	# Yakından uzağa sırala (önce oyuncunun etrafı yüklensin)
	candidates.sort_custom(func(a: Vector2i, b: Vector2i) -> bool:
		return a.distance_squared_to(center) < b.distance_squared_to(center)
	)
	for cc in candidates:
		_pending_build_queue.append(cc)
		_pending_build_set[cc] = true


func _enqueue_far_chunks_for_unload(center: Vector2i) -> void:
	var max_keep := active_chunk_radius + unload_margin_chunks
	for cc in _loaded_chunks.keys():
		var dist_x: int = abs(cc.x - center.x)
		var dist_z: int = abs(cc.y - center.y)
		if dist_x > max_keep or dist_z > max_keep:
			if not _pending_unload_queue.has(cc):
				_pending_unload_queue.append(cc)


func _process_streaming_queues() -> void:
	var start_usec := Time.get_ticks_usec()
	var budget_usec := int(frame_budget_ms * 1000.0)

	var unloaded_now := 0
	while not _pending_unload_queue.is_empty() and unloaded_now < max_chunks_unloaded_per_frame:
		var cc: Vector2i = _pending_unload_queue.pop_front()
		if _loaded_chunks.has(cc):
			var node: Node3D = _loaded_chunks[cc]
			node.queue_free()
			_loaded_chunks.erase(cc)
			unloaded_now += 1
		if Time.get_ticks_usec() - start_usec >= budget_usec:
			return

	var built_now := 0
	while not _pending_build_queue.is_empty() and built_now < max_chunks_built_per_frame:
		var cc: Vector2i = _pending_build_queue.pop_front()
		_pending_build_set.erase(cc)
		if _loaded_chunks.has(cc):
			continue
		var dx: int = abs(cc.x - _last_center_chunk.x)
		var dz: int = abs(cc.y - _last_center_chunk.y)
		if dx > active_chunk_radius + unload_margin_chunks or dz > active_chunk_radius + unload_margin_chunks:
			continue
		var with_collision := maxi(dx, dz) <= max_collision_distance_chunks
		_build_chunk_node(cc, with_collision)
		built_now += 1
		if Time.get_ticks_usec() - start_usec >= budget_usec:
			return


func _build_chunk_node(cc: Vector2i, with_collision: bool) -> void:
	var chunk := Node3D.new()
	chunk.name = "Chunk_%d_%d" % [cc.x, cc.y]
	var origin_x := float(cc.x) * chunk_size
	var origin_z := float(cc.y) * chunk_size
	chunk.position = Vector3(origin_x, 0.0, origin_z)
	_chunks_root.add_child(chunk)
	_loaded_chunks[cc] = chunk

	var rng := RandomNumberGenerator.new()
	rng.seed = int(map_seed) * 73856093 ^ (cc.x * 19349663) ^ (cc.y * 83492791)

	var house_transforms: Array[Transform3D] = []
	var roof_transforms: Array[Transform3D] = []
	var tower_transforms: Array[Transform3D] = []
	var outer_prop_transforms: Array[Transform3D] = []
	var collider_specs: Array[Dictionary] = []

	var cell_step := block_size + street_width
	var cells_per_chunk := maxi(1, int(floor(chunk_size / cell_step)))
	var margin := (chunk_size - float(cells_per_chunk) * cell_step) * 0.5 + cell_step * 0.5

	for gz in range(cells_per_chunk):
		for gx in range(cells_per_chunk):
			var local_x := margin + float(gx) * cell_step
			var local_z := margin + float(gz) * cell_step
			var world_x := origin_x + local_x
			var world_z := origin_z + local_z
			var dist_from_center := Vector2(world_x, world_z).length()

			# Başlangıç meydanını ve ana kuzey/güney bulvarını açık tut
			if dist_from_center < spawn_clear_radius:
				continue

			# SUR İÇİ: Dar sokaklı, katmanlı Shiganshina ev blokları
			if dist_from_center < (wall_radius - wall_thickness - 16.0):
				if absf(world_x) < main_boulevard_half_width or absf(world_z) < (main_boulevard_half_width * 0.72):
					continue

				# Köşe bloklarda gözetleme/saat kulesi varyantı
				var is_tower: bool = enable_towers and (not enable_houses or rng.randf() < 0.16)
				if is_tower:
					var t_h_scale := rng.randf_range(0.95, 1.38)
					var t_w_scale := rng.randf_range(0.9, 1.12)
					var yaw_t := float(rng.randi_range(0, 3)) * (PI * 0.5)
					var t_basis := Basis.from_euler(Vector3(0.0, yaw_t, 0.0)).scaled_local(Vector3(t_w_scale, t_h_scale, t_w_scale))
					var t_pos := Vector3(local_x, 0.0, local_z)
					tower_transforms.append(Transform3D(t_basis, t_pos))
					if with_collision:
						collider_specs.append({
							"pos": Vector3(local_x, 16.0 * t_h_scale, local_z),
							"size": Vector3(13.0 * t_w_scale, 32.0 * t_h_scale, 13.0 * t_w_scale),
						})
				elif enable_houses:
					# Blok içinde 2 katmanlı ev (üst üste binme yok, sokak payı korunur)
					var sub_count := 2 if rng.randf() < 0.65 else 1
					for s in range(sub_count):
						var ox := rng.randf_range(-3.0, 3.0) if sub_count == 1 else ( -7.2 if s == 0 else 7.2 )
						var oz := rng.randf_range(-3.0, 3.0)
						var h_scale := rng.randf_range(0.82, 1.45)
						var w_scale := rng.randf_range(0.88, 1.08)
						var d_scale := rng.randf_range(0.88, 1.12)
						var yaw := float(rng.randi_range(0, 3)) * (PI * 0.5) + rng.randf_range(-0.04, 0.04)
						var basis := Basis.from_euler(Vector3(0.0, yaw, 0.0)).scaled_local(Vector3(w_scale, h_scale, d_scale))
						var local_pos := Vector3(local_x + ox, 0.0, local_z + oz)
						house_transforms.append(Transform3D(basis, local_pos))

						var roof_basis := Basis.from_euler(Vector3(0.0, yaw, 0.0)).scaled_local(Vector3(w_scale, 1.0, d_scale))
						var roof_pos := Vector3(local_x + ox, 14.0 * h_scale, local_z + oz)
						roof_transforms.append(Transform3D(roof_basis, roof_pos))

						if with_collision:
							collider_specs.append({
								"pos": Vector3(local_x + ox, 7.0 * h_scale, local_z + oz),
								"size": Vector3(11.0 * w_scale, 14.0 * h_scale, 11.0 * d_scale),
							})

			# SUR DIŞI: Seyrek modüler ufuk prop'ları (ağaç/kaya/harabe)
			elif enable_outer_horizon_props and dist_from_center > (wall_radius + wall_thickness + 22.0):
				if rng.randf() < 0.42:
					var px := local_x + rng.randf_range(-14.0, 14.0)
					var pz := local_z + rng.randf_range(-14.0, 14.0)
					var ps := rng.randf_range(0.85, 2.15)
					var pyaw := rng.randf_range(0.0, TAU)
					var pbasis := Basis.from_euler(Vector3(0.0, pyaw, 0.0)).scaled_local(Vector3(ps, ps * rng.randf_range(0.8, 1.4), ps))
					outer_prop_transforms.append(Transform3D(pbasis, Vector3(px, 0.0, pz)))

	# MultiMeshInstance3D ile tek draw call toplu çizim
	if not house_transforms.is_empty():
		_add_multimesh(chunk, "HousesMMI", _house_mesh, house_transforms)
	if not roof_transforms.is_empty() and house_scene == null and CUSTOM_ASSETS.HOUSE_MODEL_PATH.is_empty():
		_add_multimesh(chunk, "RoofsMMI", _roof_mesh, roof_transforms)
	if not tower_transforms.is_empty():
		_add_multimesh(chunk, "TowersMMI", _tower_mesh, tower_transforms)
	if not outer_prop_transforms.is_empty() and not _outer_prop_meshes.is_empty():
		_add_multimesh(chunk, "OuterPropsMMI", _outer_prop_meshes[0], outer_prop_transforms)

	# Yakın chunk'lara tek bir birleşik StaticBody3D (layer 9 = World | Hookable)
	if with_collision and not collider_specs.is_empty():
		var body := StaticBody3D.new()
		body.name = "ChunkColliders"
		body.collision_layer = 9
		body.collision_mask = 0
		chunk.add_child(body)
		for spec in collider_specs:
			var col := CollisionShape3D.new()
			var box := BoxShape3D.new()
			box.size = spec["size"]
			col.shape = box
			col.position = spec["pos"]
			body.add_child(col)


func _build_outer_wall_ring() -> void:
	if not enable_outer_walls:
		return
	# Tam kapalı poligon hesaplama: segment uçları sıfır boşluk / sıfır çakışma ile birleşir
	var circumference := TAU * wall_radius
	var segment_count := maxi(16, int(round(circumference / maxf(12.0, wall_segment_length))))
	var chord_len := 2.0 * wall_radius * sin(PI / float(segment_count))
	var exact_seg_len := chord_len + 0.35 # Dikiş boşluğunu önleyen minimal snap payı

	var wall_transforms: Array[Transform3D] = []
	var body := StaticBody3D.new()
	body.name = "WallMariaCollision"
	body.collision_layer = 9
	body.collision_mask = 0
	_outer_wall_root.add_child(body)

	var base_scale_x := exact_seg_len / maxf(1.0, wall_segment_length)
	for i in range(segment_count):
		var theta := (TAU * float(i)) / float(segment_count)
		var pos := Vector3(cos(theta) * wall_radius, 0.0, sin(theta) * wall_radius)
		var tangent_yaw := -theta + PI * 0.5
		var basis := Basis.from_euler(Vector3(0.0, tangent_yaw, 0.0)).scaled_local(Vector3(base_scale_x, 1.0, 1.0))
		wall_transforms.append(Transform3D(basis, pos))

		var col := CollisionShape3D.new()
		var box := BoxShape3D.new()
		box.size = Vector3(exact_seg_len, wall_height, wall_thickness)
		col.shape = box
		col.position = Vector3(pos.x, wall_height * 0.5, pos.z)
		col.rotation.y = tangent_yaw
		body.add_child(col)

	_add_multimesh(_outer_wall_root, "WallSegmentsMMI", _wall_mesh, wall_transforms)

	# 4 Ana yön kapı burcu (Shiganshina silueti)
	var gate_transforms: Array[Transform3D] = []
	for dir_i in range(4):
		var ang := float(dir_i) * PI * 0.5
		var gp := Vector3(cos(ang) * (wall_radius - 6.0), 0.0, sin(ang) * (wall_radius - 6.0))
		var gb := Basis.from_euler(Vector3(0.0, -ang + PI * 0.5, 0.0)).scaled_local(Vector3(2.2, 1.85, 1.8))
		gate_transforms.append(Transform3D(gb, gp))
	_add_multimesh(_outer_wall_root, "GateBastionsMMI", _tower_mesh, gate_transforms)


func _build_horizon_ground() -> void:
	# Sur içi taş zemin + sur dışı geniş ufuk düzlüğü
	var outer_body := StaticBody3D.new()
	outer_body.name = "HorizonGround"
	outer_body.collision_layer = 1
	outer_body.collision_mask = 0
	outer_body.position = Vector3(0.0, -0.5, 0.0)
	add_child(outer_body)

	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(1800.0, 1.0, 1800.0)
	col.shape = box
	outer_body.add_child(col)

	var outer_mi := MeshInstance3D.new()
	var outer_mesh := BoxMesh.new()
	outer_mesh.size = Vector3(1800.0, 1.0, 1800.0)
	outer_mesh.material = _ground_outer_mat
	outer_mi.mesh = outer_mesh
	outer_body.add_child(outer_mi)

	var inner_disc := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = wall_radius - 2.0
	cyl.bottom_radius = wall_radius - 2.0
	cyl.height = 0.25
	cyl.radial_segments = 48
	cyl.material = _ground_inner_mat
	inner_disc.mesh = cyl
	inner_disc.position = Vector3(0.0, 0.42, 0.0)
	outer_body.add_child(inner_disc)


func _add_multimesh(parent: Node3D, node_name: String, mesh: Mesh, transforms: Array[Transform3D]) -> void:
	if mesh == null or transforms.is_empty():
		return
	var mmi := MultiMeshInstance3D.new()
	mmi.name = node_name
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = transforms.size()
	for i in range(transforms.size()):
		mm.set_instance_transform(i, transforms[i])
	mmi.multimesh = mm
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	parent.add_child(mmi)


func _prepare_materials_and_meshes() -> void:
	_ground_inner_mat = StandardMaterial3D.new()
	_ground_inner_mat.albedo_color = Color(0.45, 0.42, 0.37)
	_ground_inner_mat.roughness = 0.96

	_ground_outer_mat = StandardMaterial3D.new()
	_ground_outer_mat.albedo_color = Color(0.32, 0.36, 0.26)
	_ground_outer_mat.roughness = 0.98

	var wall_mat := StandardMaterial3D.new()
	wall_mat.albedo_color = Color(0.56, 0.54, 0.50)
	wall_mat.roughness = 0.96

	var house_mat := StandardMaterial3D.new()
	house_mat.albedo_color = Color(0.80, 0.74, 0.64)
	house_mat.roughness = 0.90

	var roof_mat := StandardMaterial3D.new()
	roof_mat.albedo_color = Color(0.58, 0.26, 0.18)
	roof_mat.roughness = 0.85

	var tower_mat := StandardMaterial3D.new()
	tower_mat.albedo_color = Color(0.68, 0.64, 0.57)
	tower_mat.roughness = 0.92

	var prop_mat := StandardMaterial3D.new()
	prop_mat.albedo_color = Color(0.24, 0.35, 0.22)
	prop_mat.roughness = 0.95

	# Önce Inspector'daki sahne, yoksa custom_asset_config.gd içindeki harita modeli
	_wall_mesh = _resolve_mesh(wall_scene, CUSTOM_ASSETS.WALL_MODEL_PATH)
	_house_mesh = _resolve_mesh(house_scene, CUSTOM_ASSETS.HOUSE_MODEL_PATH)

	for p_scene in prop_scenes:
		var pm := _extract_mesh_from_scene(p_scene)
		if pm != null:
			_outer_prop_meshes.append(pm)
	for p_path in CUSTOM_ASSETS.PROP_MODEL_PATHS:
		var custom_pm := _extract_mesh_from_path(str(p_path))
		if custom_pm != null:
			_outer_prop_meshes.append(custom_pm)

	if use_placeholder_meshes_when_empty:
		if _wall_mesh == null:
			var wm := BoxMesh.new()
			wm.size = Vector3(wall_segment_length, wall_height, wall_thickness)
			wm.material = wall_mat
			_wall_mesh = _offset_box_up(wm, wall_height * 0.5)

		if _house_mesh == null:
			var hm := BoxMesh.new()
			hm.size = Vector3(11.0, 14.0, 11.0)
			hm.material = house_mat
			_house_mesh = _offset_box_up(hm, 7.0)

		var rm := PrismMesh.new()
		rm.size = Vector3(12.2, 4.2, 12.2)
		rm.material = roof_mat
		_roof_mesh = _offset_prism_up(rm, 2.1)

		var tm := BoxMesh.new()
		tm.size = Vector3(13.0, 32.0, 13.0)
		tm.material = tower_mat
		_tower_mesh = _offset_box_up(tm, 16.0)

		if _outer_prop_meshes.is_empty():
			var pm_fb := CylinderMesh.new()
			pm_fb.top_radius = 0.5
			pm_fb.bottom_radius = 4.2
			pm_fb.height = 14.0
			pm_fb.radial_segments = 6
			pm_fb.material = prop_mat
			_outer_prop_meshes.append(_offset_cylinder_up(pm_fb, 7.0))


func _resolve_mesh(packed: PackedScene, path: String) -> Mesh:
	if packed != null:
		var m := _extract_mesh_from_scene(packed)
		if m != null:
			return m
	if not path.is_empty():
		return _extract_mesh_from_path(path)
	return null


func _extract_mesh_from_path(path: String) -> Mesh:
	if path.is_empty() or not ResourceLoader.exists(path):
		return null
	var res := load(path)
	if res is Mesh:
		return res as Mesh
	if res is PackedScene:
		return _extract_mesh_from_scene(res as PackedScene)
	return null


func _extract_mesh_from_scene(packed: PackedScene) -> Mesh:
	if packed == null:
		return null
	var temp := packed.instantiate()
	var found := _find_first_mesh(temp)
	temp.free()
	return found


func _find_first_mesh(node: Node) -> Mesh:
	if node is MeshInstance3D and (node as MeshInstance3D).mesh != null:
		return (node as MeshInstance3D).mesh
	for child in node.get_children():
		var m := _find_first_mesh(child)
		if m != null:
			return m
	return null


func _offset_box_up(bm: BoxMesh, y_offset: float) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.create_from(bm, 0)
	var arr := st.commit()
	var xform := Transform3D(Basis.IDENTITY, Vector3(0.0, y_offset, 0.0))
	return _translate_array_mesh(arr, xform, bm.material)


func _offset_prism_up(pm: PrismMesh, y_offset: float) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.create_from(pm, 0)
	var arr := st.commit()
	return _translate_array_mesh(arr, Transform3D(Basis.IDENTITY, Vector3(0.0, y_offset, 0.0)), pm.material)


func _offset_cylinder_up(cm: CylinderMesh, y_offset: float) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.create_from(cm, 0)
	var arr := st.commit()
	return _translate_array_mesh(arr, Transform3D(Basis.IDENTITY, Vector3(0.0, y_offset, 0.0)), cm.material)


func _translate_array_mesh(src: ArrayMesh, xform: Transform3D, mat: Material) -> ArrayMesh:
	var mdt := MeshDataTool.new()
	mdt.create_from_surface(src, 0)
	for v in range(mdt.get_vertex_count()):
		mdt.set_vertex(v, xform * mdt.get_vertex(v))
	var out := ArrayMesh.new()
	mdt.commit_to_surface(out)
	if mat != null:
		out.surface_set_material(0, mat)
	return out
