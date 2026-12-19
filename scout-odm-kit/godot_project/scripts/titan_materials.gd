class_name TitanMaterials
extends RefCounted
## 3 Titan varyantı, özel karakter ve ODM teçhizatı (.obj/.glb/.fbx) için
## PBR doku (texture) ve materyal yöneticisi (Godot 4.8).
## res://textures/ altında gelen kas/deri albedo, normal, roughness ve ceket dokularını
## yer tutuculara ve dokusuz/siyah kalmış harici modellere otomatik uygular.

const CUSTOM_ASSETS := preload("res://scripts/custom_asset_config.gd")

const DEFAULT_ALBEDO_PATHS := {
	0: "res://textures/titan_heavy_albedo.png",
	1: "res://textures/titan_pure_albedo.png",
	2: "res://textures/titan_fast_albedo.png",
}
const DEFAULT_NORMAL_PATH := "res://textures/titan_skin_normal.png"
const DEFAULT_ROUGHNESS_PATH := "res://textures/titan_skin_roughness.png"
const SCOUT_JACKET_TEX_PATH := "res://textures/scout_jacket_albedo.png"

const FALLBACK_COLORS := {
	0: Color(0.72, 0.57, 0.45, 1.0), # Ağır Hantal Dev: toprak/bronz ten
	1: Color(0.86, 0.69, 0.58, 1.0), # Saf Akılsız: klasik sıcak ten
	2: Color(0.79, 0.50, 0.42, 1.0), # Küçük Hızlı Anormal: kızıl/gergin kas tonu
}


static func _load_texture(path: String) -> Texture2D:
	if path.is_empty() or not ResourceLoader.exists(path):
		return null
	var res := load(path)
	if res is Texture2D:
		return res as Texture2D
	return null


static func build_titan_material(variant_idx: int, triplanar: bool = false) -> StandardMaterial3D:
	var idx: int = clampi(variant_idx, 0, 2)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color.WHITE

	var override_path: String = CUSTOM_ASSETS.get_titan_texture_override(idx)
	var albedo_tex: Texture2D = null
	if not override_path.is_empty():
		albedo_tex = _load_texture(override_path)
	if albedo_tex == null:
		albedo_tex = _load_texture(str(DEFAULT_ALBEDO_PATHS.get(idx, "")))

	if albedo_tex != null:
		mat.albedo_texture = albedo_tex
	else:
		mat.albedo_color = FALLBACK_COLORS.get(idx, Color(0.84, 0.67, 0.56, 1.0))

	var normal_tex: Texture2D = _load_texture(DEFAULT_NORMAL_PATH)
	if normal_tex != null:
		mat.normal_enabled = true
		mat.normal_texture = normal_tex
		mat.normal_scale = 1.15 if idx == 0 else (1.35 if idx == 2 else 0.9)

	var rough_tex: Texture2D = _load_texture(DEFAULT_ROUGHNESS_PATH)
	if rough_tex != null:
		mat.roughness_texture = rough_tex
		mat.roughness = 0.88 if idx == 0 else (0.72 if idx == 2 else 0.82)
	else:
		mat.roughness = 0.84

	mat.rim_enabled = true
	mat.rim = 0.22
	mat.rim_tint = 0.45

	if triplanar:
		mat.uv1_triplanar = true
		mat.uv1_world_triplanar = false
		mat.uv1_scale = Vector3(0.42, 0.42, 0.42)
	else:
		mat.uv1_scale = Vector3(2.0, 2.0, 2.0)

	return mat


static func build_odm_gear_material(part_name: String, slot: String) -> StandardMaterial3D:
	var key: String = (part_name + "_" + slot).to_lower()
	var mat := StandardMaterial3D.new()
	var rough_tex: Texture2D = _load_texture(DEFAULT_ROUGHNESS_PATH)

	if "sword" in key or "blade" in key or "kilic" in key or slot == "both_hands" or slot == "hand_left" or slot == "hand_right":
		# Yüksek karbon çelik bıçak
		mat.albedo_color = Color(0.79, 0.83, 0.88, 1.0)
		mat.metallic = 0.88
		mat.roughness = 0.24
	elif "gas" in key or "tank" in key or "scabbard" in key or "sheath" in key or slot == "scabbards_pair":
		# Mat çelik-gri gaz tüpü ve kın gövdesi
		mat.albedo_color = Color(0.39, 0.43, 0.46, 1.0)
		mat.metallic = 0.72
		mat.roughness = 0.36
	elif "cord" in key or "cable" in key or "wire" in key or "rope" in key:
		# Örgülü koyu çelik halat / kablo
		mat.albedo_color = Color(0.22, 0.24, 0.27, 1.0)
		mat.metallic = 0.62
		mat.roughness = 0.45
	else:
		# Bel türbin çekirdeği / donanım gövdesi (koyu demir + hafif bronz parıltı)
		mat.albedo_color = Color(0.31, 0.33, 0.36, 1.0)
		mat.metallic = 0.80
		mat.roughness = 0.32

	if rough_tex != null:
		mat.roughness_texture = rough_tex
		mat.uv1_triplanar = true
		mat.uv1_scale = Vector3(2.2, 2.2, 2.2)

	mat.rim_enabled = true
	mat.rim = 0.32
	mat.rim_tint = 0.55
	return mat


static func apply_odm_gear_materials(root: Node3D, part_name: String, slot: String) -> void:
	if root == null:
		return
	var fallback_mat: StandardMaterial3D = build_odm_gear_material(part_name, slot)
	var stack: Array[Node] = [root]
	while not stack.is_empty():
		var current: Node = stack.pop_back()
		if current is MeshInstance3D:
			var mi: MeshInstance3D = current as MeshInstance3D
			if mi.mesh != null:
				var surf_count: int = mi.mesh.get_surface_count()
				for s in range(surf_count):
					var existing: Material = mi.get_active_material(s)
					if existing == null:
						mi.set_surface_override_material(s, fallback_mat)
					elif existing is BaseMaterial3D:
						var bm: BaseMaterial3D = existing as BaseMaterial3D
						if bm.albedo_texture == null:
							mi.set_surface_override_material(s, fallback_mat)
						elif bm.albedo_color.get_luminance() < 0.12:
							var dup: BaseMaterial3D = bm.duplicate() as BaseMaterial3D
							dup.albedo_color = Color.WHITE
							mi.set_surface_override_material(s, dup)
		for child in current.get_children():
			stack.append(child)


static func apply_player_fallback_materials(root: Node3D) -> void:
	if root == null:
		return
	var jacket_tex: Texture2D = _load_texture(SCOUT_JACKET_TEX_PATH)
	var fallback_mat := StandardMaterial3D.new()
	if jacket_tex != null:
		fallback_mat.albedo_texture = jacket_tex
		fallback_mat.albedo_color = Color.WHITE
		fallback_mat.uv1_triplanar = true
		fallback_mat.uv1_scale = Vector3(1.8, 1.8, 1.8)
	else:
		fallback_mat.albedo_color = Color(0.50, 0.34, 0.21, 1.0)
	fallback_mat.roughness = 0.80
	fallback_mat.metallic = 0.05
	fallback_mat.rim_enabled = true
	fallback_mat.rim = 0.28
	fallback_mat.rim_tint = 0.40

	var stack: Array[Node] = [root]
	while not stack.is_empty():
		var current: Node = stack.pop_back()
		if current is MeshInstance3D:
			var mi: MeshInstance3D = current as MeshInstance3D
			if mi.mesh != null:
				var surf_count: int = mi.mesh.get_surface_count()
				for s in range(surf_count):
					var existing: Material = mi.get_active_material(s)
					if existing == null:
						mi.set_surface_override_material(s, fallback_mat)
					elif existing is BaseMaterial3D:
						var bm: BaseMaterial3D = existing as BaseMaterial3D
						if bm.albedo_texture == null:
							var lum: float = bm.albedo_color.get_luminance()
							# Siyah veya yüksek metalik/dokusuz materyallerin karakteri simsiyah yapmasını önle
							if lum < 0.14 or (bm.metallic > 0.65 and lum < 0.35):
								mi.set_surface_override_material(s, fallback_mat)
						elif bm.albedo_color.get_luminance() < 0.12 or bm.metallic > 0.85:
							var dup: BaseMaterial3D = bm.duplicate() as BaseMaterial3D
							dup.albedo_color = Color.WHITE
							dup.metallic = minf(dup.metallic, 0.2)
							dup.roughness = maxf(dup.roughness, 0.55)
							mi.set_surface_override_material(s, dup)
		for child in current.get_children():
			stack.append(child)


static func apply_to_placeholder(visuals: Node3D, variant_idx: int) -> void:
	if visuals == null:
		return
	var mat: StandardMaterial3D = build_titan_material(variant_idx, false)
	for child_name: String in ["TorsoMesh", "HeadMesh", "LeftArmMesh", "RightArmMesh", "LeftLegMesh", "RightLegMesh"]:
		var mi: MeshInstance3D = visuals.get_node_or_null(child_name) as MeshInstance3D
		if mi != null:
			mi.material_override = mat


static func apply_to_custom_model(root: Node3D, variant_idx: int) -> void:
	if root == null:
		return
	var idx: int = clampi(variant_idx, 0, 2)
	var override_path: String = CUSTOM_ASSETS.get_titan_texture_override(idx)
	var has_explicit_override: bool = (not override_path.is_empty()) and ResourceLoader.exists(override_path)

	var fallback_mat: StandardMaterial3D = build_titan_material(idx, true)
	var normal_tex: Texture2D = _load_texture(DEFAULT_NORMAL_PATH)
	var rough_tex: Texture2D = _load_texture(DEFAULT_ROUGHNESS_PATH)

	var stack: Array[Node] = [root]
	while not stack.is_empty():
		var current: Node = stack.pop_back()
		if current is MeshInstance3D:
			var mi: MeshInstance3D = current as MeshInstance3D
			if mi.mesh == null:
				continue
			if has_explicit_override:
				mi.material_override = fallback_mat
				continue

			var surf_count: int = mi.mesh.get_surface_count()
			for s in range(surf_count):
				var existing: Material = mi.get_active_material(s)
				if existing == null:
					mi.set_surface_override_material(s, fallback_mat)
				elif existing is BaseMaterial3D:
					var bm: BaseMaterial3D = existing as BaseMaterial3D
					if bm.albedo_texture == null:
						mi.set_surface_override_material(s, fallback_mat)
					else:
						if bm.normal_texture == null and normal_tex != null:
							var dup: BaseMaterial3D = bm.duplicate() as BaseMaterial3D
							dup.normal_enabled = true
							dup.normal_texture = normal_tex
							dup.normal_scale = 0.65
							if dup.roughness_texture == null and rough_tex != null:
								dup.roughness_texture = rough_tex
							mi.set_surface_override_material(s, dup)

		for child in current.get_children():
			stack.append(child)


static func apply_scout_jacket_texture(placeholder_rig: Node3D) -> void:
	if placeholder_rig == null:
		return
	var tex: Texture2D = _load_texture(SCOUT_JACKET_TEX_PATH)
	if tex == null:
		return
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = tex
	mat.roughness = 0.86
	mat.uv1_triplanar = true
	mat.uv1_scale = Vector3(1.8, 1.8, 1.8)
	for rel: String in ["Torso/TorsoMesh", "LeftArm/ArmMesh", "RightArm/ArmMesh"]:
		var mi: MeshInstance3D = placeholder_rig.get_node_or_null(rel) as MeshInstance3D
		if mi != null:
			mi.material_override = mat
