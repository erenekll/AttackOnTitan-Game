extends Node
## Yüklenen özel 3B modellerin (.glb, .gltf, .obj, .fbx, .dae, .blend, .stl, .ply, .tscn),
## parçalı ODM teçhizatının, 3 Titan varyantının (15m / 15m / 5–7m) ve
## Shiganshina harita parçalarının yollarını tutar (Godot 4.8).
## Web arayüzünde dosya rollerini atayıp ZIP indirdiğinizde bu dosya otomatik güncellenir.

const USE_PROCEDURAL_RIG_MODELS: bool = true

const PLAYER_MODEL_PATH: String = ""
const PLAYER_MODEL_SCALE: float = 1.0
const PLAYER_TARGET_HEIGHT: float = 1.75
const PLAYER_MODEL_FACING_OFFSET_DEG: float = 0.0

## 3 Özel Titan varyantı ve gerçek metre boyları
const TITAN_HEAVY_MODEL_PATH: String = ""
const TITAN_HEAVY_SCALE: float = 1.0
const TITAN_HEAVY_TARGET_HEIGHT: float = 15.0

const TITAN_PURE_MODEL_PATH: String = ""
const TITAN_PURE_SCALE: float = 1.0
const TITAN_PURE_TARGET_HEIGHT: float = 15.0

const TITAN_FAST_MODEL_PATH: String = ""
const TITAN_FAST_SCALE: float = 1.0
const TITAN_FAST_MIN_HEIGHT: float = 5.0
const TITAN_FAST_MAX_HEIGHT: float = 7.0

## Blender/Mixamo/Sketchfab kaynaklı .glb Titan'lar çoğu zaman +Z yönüne bakar.
## Godot'da ön yön -Z olduğu için varsayılan 180° döndürme ile yüzleri oyuncuya bakar
## ve ense (NapeHitbox) tam olarak +Z sırt hizasına oturur.
const TITAN_MODEL_FACING_OFFSET_DEG: float = 180.0

## Genel yedek Titan modeli (varyant bazlı model yoksa kullanılır)
const TITAN_MODEL_PATH: String = ""
const TITAN_MODEL_SCALE: float = 1.0

## İsteğe bağlı özel Titan doku (texture) yolları (boşsa res://textures/titan_*.png kullanılır)
const TITAN_HEAVY_TEXTURE_PATH: String = ""
const TITAN_PURE_TEXTURE_PATH: String = ""
const TITAN_FAST_TEXTURE_PATH: String = ""
const TITAN_GENERIC_TEXTURE_PATH: String = ""

const HIDE_PLACEHOLDER_BODY: bool = false
const HIDE_PLACEHOLDER_GEAR: bool = false

## Harita modelleri (WorldStreamer / MapGenerator tarafından otomatik okunur)
const WALL_MODEL_PATH: String = ""
const HOUSE_MODEL_PATH: String = ""
const PROP_MODEL_PATHS: Array = []

## Parçalı teçhizat listesi. Her eleman:
## { "path": String, "name": String, "slot": String, "scale": float, "offset": Vector3, "rot_deg": Vector3 }
const GEAR_PARTS: Array = []


static func instantiate_model(model_path: String, scale_val: float, node_name: String) -> Node3D:
	if model_path.is_empty() or not ResourceLoader.exists(model_path):
		return null
	var res := load(model_path)
	if res == null:
		return null

	var node: Node3D = null
	if res is PackedScene:
		var inst := (res as PackedScene).instantiate()
		if inst is Node3D:
			node = inst
		else:
			inst.queue_free()
			return null
	elif res is Mesh:
		var mesh_inst := MeshInstance3D.new()
		mesh_inst.mesh = res as Mesh
		node = mesh_inst
	else:
		return null

	node.name = node_name
	node.scale = Vector3.ONE * maxf(0.001, scale_val)
	return node


static func compute_local_aabb(root: Node3D) -> AABB:
	var has_bounds: bool = false
	var combined: AABB = AABB()
	var stack: Array = [{ "node": root, "xform": Transform3D.IDENTITY }]

	while not stack.is_empty():
		var item: Dictionary = stack.pop_back()
		var current: Node = item["node"]
		var xform: Transform3D = item["xform"]

		if current is MeshInstance3D:
			var mi: MeshInstance3D = current as MeshInstance3D
			if mi.mesh != null:
				var mesh_aabb: AABB = mi.mesh.get_aabb()
				var world_aabb: AABB = xform * mesh_aabb
				if not has_bounds:
					combined = world_aabb
					has_bounds = true
				else:
					combined = combined.merge(world_aabb)

		for child in current.get_children():
			if child is Node3D:
				var child_3d: Node3D = child as Node3D
				stack.append({ "node": child_3d, "xform": xform * child_3d.transform })

	return combined if has_bounds else AABB()


static func fit_model_to_height(
	node: Node3D,
	target_height_m: float,
	user_scale_mult: float = 1.0,
	yaw_offset_deg: float = 0.0
) -> float:
	if node == null or target_height_m <= 0.0:
		return 0.0
	var local_aabb: AABB = compute_local_aabb(node)
	if local_aabb.size.y <= 0.0001:
		return 0.0

	var desired_h: float = maxf(0.1, target_height_m * maxf(0.05, user_scale_mult))
	var uniform_scale: float = desired_h / local_aabb.size.y
	node.scale = Vector3.ONE * uniform_scale
	node.rotation_degrees = Vector3(0.0, yaw_offset_deg, 0.0)

	# Modelin ayak tabanını y = 0.0 zemin hizasına tam oturt ve dönüş açısına göre yatay merkezle
	var center_x: float = local_aabb.position.x + local_aabb.size.x * 0.5
	var center_z: float = local_aabb.position.z + local_aabb.size.z * 0.5
	var local_offset: Vector3 = Vector3(
		-center_x * uniform_scale,
		-local_aabb.position.y * uniform_scale,
		-center_z * uniform_scale
	)
	var yaw_basis: Basis = Basis.from_euler(Vector3(0.0, deg_to_rad(yaw_offset_deg), 0.0))
	node.position = yaw_basis * local_offset
	return desired_h


static func compute_gear_target_extent(player_height_m: float, part_name: String, slot: String) -> float:
	var h: float = maxf(1.0, player_height_m)
	var key: String = (part_name + "_" + slot).to_lower()
	if "sword" in key or "blade" in key or "kilic" in key or slot == "both_hands" or slot == "hand_left" or slot == "hand_right":
		return h * 0.54 # ~0.95 m bıçak
	if "gas" in key or "tank" in key or "scabbard" in key or "sheath" in key or slot == "scabbards_pair":
		return h * 0.42 # ~0.74 m gaz tüpü / kın
	if "cord" in key or "cable" in key or "wire" in key or "rope" in key:
		return h * 0.44 # ~0.77 m çelik kablo / halat grubu
	if "core" in key or "turbine" in key or "gear" in key or slot == "waist_back":
		return h * 0.34 # ~0.60 m bel çekirdek ünitesi
	return h * 0.42


static func fit_gear_to_player(
	node: Node3D,
	player_height_m: float,
	part_name: String,
	slot: String,
	user_scale_mult: float = 1.0
) -> float:
	if node == null:
		return 0.0
	var local_aabb: AABB = compute_local_aabb(node)
	var max_dim: float = maxf(local_aabb.size.x, maxf(local_aabb.size.y, local_aabb.size.z))
	if max_dim <= 0.0001:
		return 0.0

	var base_target: float = compute_gear_target_extent(player_height_m, part_name, slot)
	# Aşırı büyük/devasa .obj ihraçlarını ve yanlış çarpanları 1.75m karaktere göre güvenle sınırla
	var clamped_mult: float = clampf(user_scale_mult, 0.15, 2.2)
	var desired_extent: float = base_target * clamped_mult
	var uniform_scale: float = desired_extent / max_dim
	node.scale = Vector3.ONE * uniform_scale

	# Parçayı kendi geometrik merkezine oturt (ekleme düzgün yapışsın, uzağa fırlamasın)
	var center: Vector3 = local_aabb.position + local_aabb.size * 0.5
	node.position = -center * uniform_scale
	return desired_extent


static func get_titan_model_path(variant_idx: int) -> String:
	match variant_idx:
		0:
			if not TITAN_HEAVY_MODEL_PATH.is_empty():
				return TITAN_HEAVY_MODEL_PATH
		1:
			if not TITAN_PURE_MODEL_PATH.is_empty():
				return TITAN_PURE_MODEL_PATH
		2:
			if not TITAN_FAST_MODEL_PATH.is_empty():
				return TITAN_FAST_MODEL_PATH
	return TITAN_MODEL_PATH


static func get_titan_scale_mult(variant_idx: int) -> float:
	match variant_idx:
		0:
			if not TITAN_HEAVY_MODEL_PATH.is_empty():
				return TITAN_HEAVY_SCALE
		1:
			if not TITAN_PURE_MODEL_PATH.is_empty():
				return TITAN_PURE_SCALE
		2:
			if not TITAN_FAST_MODEL_PATH.is_empty():
				return TITAN_FAST_SCALE
	return TITAN_MODEL_SCALE


static func get_titan_texture_override(variant_idx: int) -> String:
	match variant_idx:
		0:
			if not TITAN_HEAVY_TEXTURE_PATH.is_empty():
				return TITAN_HEAVY_TEXTURE_PATH
		1:
			if not TITAN_PURE_TEXTURE_PATH.is_empty():
				return TITAN_PURE_TEXTURE_PATH
		2:
			if not TITAN_FAST_TEXTURE_PATH.is_empty():
				return TITAN_FAST_TEXTURE_PATH
	return TITAN_GENERIC_TEXTURE_PATH
