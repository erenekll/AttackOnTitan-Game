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


## Katmanlı, derinlikli ve parlaklık ayrımlı gerçekçi kesik izi materyali (Godot 4 ShaderMaterial).
## - Koyu pıhtılaşmış merkez + kenarlarda taze parlak kan tonu
## - Kabarmış kesik dudakları (lip normal) + ıslak/kuru roughness ayrımı
## - Parallax katmanlı derinlik hissi + kritik ense (nape) çapraz/spiral maskesi
static func build_wound_decal_material(is_nape_crit: bool = false, depth_scale: float = 1.0) -> ShaderMaterial:
	var shader := Shader.new()
	shader.code = """
shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled;

uniform float fade : hint_range(0.0, 1.0) = 1.0;
uniform float depth_strength : hint_range(0.0, 2.0) = 1.0;
uniform float is_nape_crit : hint_range(0.0, 1.0) = 0.0;
uniform float heat_pulse : hint_range(0.0, 1.0) = 0.65;

float gash_field(vec2 uv_local, float half_len, float half_w) {
	float nx = uv_local.x / max(half_len, 0.001);
	float taper = pow(max(0.0, 1.0 - nx * nx), 1.35);
	float bend = sin(uv_local.x * 7.2) * 0.045;
	float dist = abs(uv_local.y - bend) / max(half_w * taper, 0.001);
	return dist;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	// Hafif parallax derinlik kayması
	vec2 view_xy = normalize(VIEW + vec3(0.0001)).xy;
	vec2 p_deep = p - view_xy * (0.045 * depth_strength);

	float g_main = gash_field(p_deep, 0.92, 0.24);
	float g_lip = gash_field(p, 0.95, 0.34);

	float mask_cross = 999.0;
	if (is_nape_crit > 0.5) {
		float ca = cos(0.72);
		float sa = sin(0.72);
		vec2 pc = mat2(vec2(ca, -sa), vec2(sa, ca)) * p_deep;
		mask_cross = gash_field(pc, 0.85, 0.22);
	}
	float g = min(g_main, mask_cross);

	float alpha_outer = 1.0 - smoothstep(1.05, 1.85, g_lip);
	float alpha_core = 1.0 - smoothstep(0.0, 0.92, g);
	float lip_ring = smoothstep(0.55, 0.98, g_lip) * (1.0 - smoothstep(0.98, 1.48, g_lip));
	float clotted_center = 1.0 - smoothstep(0.0, 0.48, g);

	vec3 col_clotted = vec3(0.11, 0.012, 0.016);
	vec3 col_fresh = vec3(0.66, 0.045, 0.062);
	vec3 col_lip = vec3(0.42, 0.055, 0.055);
	vec3 col_heat = vec3(0.98, 0.28, 0.16);

	vec3 col = mix(col_fresh, col_clotted, clotted_center);
	col = mix(col, col_lip, lip_ring * 0.55);
	float hot_band = (1.0 - smoothstep(0.0, 0.28, g)) * heat_pulse;
	col += col_heat * hot_band * 0.45;

	// Kabarmış kesik dudağı normali (lip normal illüzyonu)
	float dy = sign(p.y) * lip_ring * 0.58;
	float dx = (p.x * 0.18) * lip_ring;
	NORMAL = normalize(NORMAL + vec3(dx, dy, 0.0) * depth_strength);

	ALBEDO = col;
	EMISSION = col_heat * hot_band * 0.55;
	ROUGHNESS = mix(0.82, 0.14, clamp(alpha_core + lip_ring * 0.4, 0.0, 1.0));
	SPECULAR = mix(0.28, 0.85, alpha_core);
	ALPHA = clamp(max(alpha_outer * 0.72, alpha_core), 0.0, 1.0) * fade;
}
"""
	var mat := ShaderMaterial.new()
	mat.shader = shader
	mat.set_shader_parameter("fade", 1.0)
	mat.set_shader_parameter("depth_strength", clampf(depth_scale, 0.2, 1.8))
	mat.set_shader_parameter("is_nape_crit", 1.0 if is_nape_crit else 0.0)
	mat.set_shader_parameter("heat_pulse", 0.9 if is_nape_crit else 0.55)
	return mat


## Yenilen Titan gövdesi için kademeli buharlaşma/dissolve materyal yardımcısı.
static func build_titan_dissolve_material(base_color: Color = Color(0.84, 0.67, 0.56)) -> ShaderMaterial:
	var shader := Shader.new()
	shader.code = """
shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back;

uniform vec4 skin_color : source_color = vec4(0.84, 0.67, 0.56, 1.0);
uniform float dissolve_progress : hint_range(0.0, 1.0) = 0.0;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

void fragment() {
	float n = hash21(floor(UV * 36.0));
	float threshold = dissolve_progress;
	if (n < threshold) {
		discard;
	}
	float edge = 1.0 - smoothstep(threshold, threshold + 0.12, n);
	vec3 ember = vec3(1.0, 0.72, 0.68);
	ALBEDO = mix(skin_color.rgb, ember, edge * 0.65);
	EMISSION = ember * edge * 1.4;
	ROUGHNESS = 0.78;
}
"""
	var mat := ShaderMaterial.new()
	mat.shader = shader
	mat.set_shader_parameter("skin_color", base_color)
	mat.set_shader_parameter("dissolve_progress", 0.0)
	return mat


## Eren Savaş Titanı (Attack Titan) PBR deri + ter/kas parlaklık ayrımı + vertex-color kor damar shader'ı.
## - roughness: 0.75 (normal deri), 0.45 (kas lifleri / ter parlaklığı)
## - ember_intensity: dönüşüm sonrası vücuttan sızan kırmızımsı-turuncu ısı/buhar kor parıltısı
static func build_attack_titan_skin_material(ember_intensity: float = 0.28) -> ShaderMaterial:
	var shader := Shader.new()
	shader.code = """
shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back;

uniform vec4 skin_base : source_color = vec4(0.73, 0.59, 0.42, 1.0);
uniform vec4 muscle_tint : source_color = vec4(0.36, 0.24, 0.14, 1.0);
uniform vec4 ember_color : source_color = vec4(1.0, 0.42, 0.13, 1.0);
uniform float ember_intensity : hint_range(0.0, 4.0) = 0.28;
uniform float hardening_amount : hint_range(0.0, 1.0) = 0.0;
uniform float pulse_time = 0.0;

void fragment() {
	float fiber = sin(UV.y * 54.0 + sin(UV.x * 18.0) * 1.4) * 0.5 + 0.5;
	float vein_wave = sin(UV.x * 28.0 + UV.y * 22.0 + pulse_time * 3.0) * 0.5 + 0.5;
	float vein_mask = pow(max(0.0, 1.0 - abs(fiber - 0.5) * 2.4), 3.0) * smoothstep(0.55, 0.96, vein_wave);
	float v_ember = clamp(COLOR.r, 0.0, 1.0);
	float glow = (vein_mask * 0.65 + v_ember * 0.85) * ember_intensity;

	vec3 base_col = mix(skin_base.rgb, muscle_tint.rgb, fiber * 0.42);
	vec3 crystal_col = vec3(0.76, 0.93, 1.0);
	ALBEDO = mix(base_col, crystal_col, hardening_amount * 0.72);
	// Normal deri pürüzlülüğü 0.75, kas lifi / ter parlaklığı 0.45
	ROUGHNESS = mix(mix(0.75, 0.45, fiber), 0.14, hardening_amount);
	SPECULAR = mix(0.45, 0.95, hardening_amount);
	METALLIC = hardening_amount * 0.35;
	float rim = pow(1.0 - max(0.0, dot(NORMAL, VIEW)), 3.0);
	EMISSION = ember_color.rgb * glow * 1.45 + vec3(0.32, 0.78, 1.0) * hardening_amount * (0.9 + rim * 2.2);
}
"""
	var mat := ShaderMaterial.new()
	mat.shader = shader
	mat.set_shader_parameter("ember_intensity", ember_intensity)
	mat.set_shader_parameter("hardening_amount", 0.0)
	mat.set_shader_parameter("pulse_time", 0.0)
	return mat


## Eren Savaş Titanı bağımsız emissive zümrüt yeşili göz materyali (glow_intensity: 4.0).
static func build_attack_titan_eye_material(glow_intensity: float = 4.0) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.24, 1.0, 0.42, 1.0)
	mat.emission_enabled = true
	mat.emission = Color(0.18, 1.0, 0.38)
	mat.emission_energy_multiplier = glow_intensity
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return mat


## El ve eklemler için kristalize mavi/beyaz Sertleşme (Hardening) shader'ı.
static func build_hardening_crystal_material(strength: float = 1.0) -> ShaderMaterial:
	var shader := Shader.new()
	shader.code = """
shader_type spatial;
render_mode blend_add, depth_draw_never, cull_back;

uniform float strength : hint_range(0.0, 1.0) = 1.0;
uniform vec4 crystal_core : source_color = vec4(0.84, 0.96, 1.0, 1.0);
uniform vec4 crystal_edge : source_color = vec4(0.22, 0.68, 1.0, 1.0);

void fragment() {
	float fres = pow(1.0 - max(0.0, dot(NORMAL, VIEW)), 2.2);
	float facet = abs(sin(UV.x * 24.0 + UV.y * 16.0));
	vec3 col = mix(crystal_edge.rgb, crystal_core.rgb, clamp(facet * 0.55 + fres * 0.65, 0.0, 1.0));
	ALBEDO = col;
	EMISSION = col * (1.8 + fres * 2.8) * strength;
	ROUGHNESS = 0.08;
	SPECULAR = 1.0;
	ALPHA = clamp((0.28 + fres * 0.68) * strength, 0.0, 0.96);
}
"""
	var mat := ShaderMaterial.new()
	mat.shader = shader
	mat.set_shader_parameter("strength", clampf(strength, 0.0, 1.0))
	return mat


## Beast Titan (Canavar Titan) yoğun koyu kahverengi kürk shader/materyali.
static func build_beast_fur_material() -> ShaderMaterial:
	var shader := Shader.new()
	shader.code = """
shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back;

uniform vec4 fur_dark : source_color = vec4(0.18, 0.10, 0.055, 1.0);
uniform vec4 fur_tip : source_color = vec4(0.36, 0.22, 0.125, 1.0);
uniform float pulse_time = 0.0;

void fragment() {
	float strand = sin(UV.x * 120.0 + sin(UV.y * 28.0) * 1.8) * 0.5 + 0.5;
	float tuft = sin(UV.y * 42.0) * 0.5 + 0.5;
	float rim = pow(1.0 - max(0.0, dot(NORMAL, VIEW)), 2.4);
	ALBEDO = mix(fur_dark.rgb, fur_tip.rgb, clamp(strand * 0.55 + tuft * 0.25 + rim * 0.45, 0.0, 1.0));
	ROUGHNESS = mix(0.95, 0.78, rim);
	SPECULAR = 0.18;
}
"""
	var mat := ShaderMaterial.new()
	mat.shader = shader
	mat.set_shader_parameter("pulse_time", 0.0)
	return mat


## Armored Titan (Zırhlı Titan) kırılabilir kemiksi krem/altın zırh plakası materyali (roughness: 0.85).
static func build_armored_plate_material() -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.84, 0.76, 0.52, 1.0)
	mat.roughness = 0.85
	mat.metallic = 0.12
	mat.rim_enabled = true
	mat.rim = 0.24
	mat.rim_tint = 0.55
	return mat


## Armored Titan eklem araları nemli kırmızı açık kas dokusu (roughness: 0.38).
static func build_armored_muscle_material() -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.58, 0.14, 0.12, 1.0)
	mat.roughness = 0.38
	mat.metallic = 0.04
	return mat


## Female Titan (Dişi Titan) kırmızı kas lifleri materyali.
static func build_female_muscle_material() -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.56, 0.13, 0.14, 1.0)
	mat.roughness = 0.42
	mat.rim_enabled = true
	mat.rim = 0.20
	return mat


## Female Titan beyaz-porselen dış deri katmanı materyali.
static func build_female_skin_material() -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.90, 0.80, 0.75, 1.0)
	mat.roughness = 0.68
	return mat


## Colossal Titan (Devasa Titan) derisiz kırmızı kas ve sürekli ısı/buhar kor shader'ı.
static func build_colossal_muscle_material(ember_intensity: float = 1.6) -> ShaderMaterial:
	var shader := Shader.new()
	shader.code = """
shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back;

uniform vec4 muscle_base : source_color = vec4(0.62, 0.13, 0.11, 1.0);
uniform vec4 muscle_dark : source_color = vec4(0.28, 0.05, 0.05, 1.0);
uniform vec4 heat_col : source_color = vec4(1.0, 0.42, 0.12, 1.0);
uniform float ember_intensity : hint_range(0.0, 4.0) = 1.6;
uniform float pulse_time = 0.0;

void fragment() {
	float fiber = sin(UV.y * 82.0 + sin(UV.x * 16.0) * 1.4) * 0.5 + 0.5;
	float pulse = 0.75 + 0.25 * sin(pulse_time * 3.8 + UV.y * 6.0);
	float rim = pow(1.0 - max(0.0, dot(NORMAL, VIEW)), 2.5);
	ALBEDO = mix(muscle_dark.rgb, muscle_base.rgb, fiber);
	ROUGHNESS = mix(0.58, 0.34, fiber);
	EMISSION = heat_col.rgb * (rim * 0.55 + (1.0 - fiber) * 0.16) * ember_intensity * pulse;
}
"""
	var mat := ShaderMaterial.new()
	mat.shader = shader
	mat.set_shader_parameter("ember_intensity", ember_intensity)
	mat.set_shader_parameter("pulse_time", 0.0)
	return mat


## Colossal Titan nükleer dönüşüm flaşı ve sıcak buhar duvarı materyali.
static func build_colossal_steam_material() -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(1.0, 0.94, 0.90, 0.55)
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.52, 0.24)
	mat.emission_energy_multiplier = 1.15
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return mat


static func build_nuclear_flash_material() -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(1.0, 0.88, 0.62, 0.85)
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.56, 0.18)
	mat.emission_energy_multiplier = 4.5
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return mat

