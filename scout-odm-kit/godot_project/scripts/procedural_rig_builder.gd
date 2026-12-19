class_name ProceduralRigBuilder
extends RefCounted
## Godot 4.8 için tamamen üçgen mesh (SurfaceTool / ArrayMesh) ile şekillendirilmiş,
## organik anatomiye sahip, yüksek eklem sayılı prosedürel karakter ve Titan üreticisi.
## - Ana Karakter (1.75 m, 34 rig girdisi): Yumuşak normalli loft gövde/kol/bacak/kafa,
##   kıvrımlı üçgen kumaş 3 parçalı pelerin ve etek, sivri üçgen saç tutamları,
##   elmas profilli keskin çelik bıçaklar (varsayılan kında -> X/1 ile çekme/koyma).
## - 3 Titan Varyantı (26 eklem): Kaslı göğüs/karın/sırt loft geometrisi, yuvarlak omuz
##   ve diz eklemleri, küresel parlak gözler, çökük göz çukurları, 9+9 sivri konik diş/köpek
##   dişi, kıvrımlı hareketli dil ve pençeli eller.
##
## Eksen kuralı: Ön yüz -Z, sırt/ense +Z, ayak tabanı tam y = 0.0.
## Her rig düğümü "rig_joints" (Dictionary) metadata'sı ile tüm eklem pivotlarını dışarı açar.

const TITAN_MATERIALS := preload("res://scripts/titan_materials.gd")


static func _make_mat(
	color: Color,
	roughness: float = 0.82,
	metallic: float = 0.0,
	rim: float = 0.18,
	emission_color: Color = Color(0.0, 0.0, 0.0),
	emission_energy: float = 0.0
) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = roughness
	m.metallic = metallic
	if rim > 0.0:
		m.rim_enabled = true
		m.rim = rim
		m.rim_tint = 0.35
	if emission_energy > 0.0:
		m.emission_enabled = true
		m.emission = emission_color
		m.emission_energy_multiplier = emission_energy
	return m


static func _add_pivot(parent: Node3D, node_name: String, pos: Vector3) -> Node3D:
	var n := Node3D.new()
	n.name = node_name
	n.position = pos
	parent.add_child(n)
	return n


static func _add_mesh_node(parent: Node3D, node_name: String, mesh: Mesh, mat: Material, pos: Vector3 = Vector3.ZERO, rot_deg: Vector3 = Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.name = node_name
	mi.mesh = mesh
	if mat != null:
		mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	parent.add_child(mi)
	return mi


static func _add_box(parent: Node3D, node_name: String, size: Vector3, pos: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO) -> MeshInstance3D:
	var bm := BoxMesh.new()
	bm.size = size
	return _add_mesh_node(parent, node_name, bm, mat, pos, rot_deg)


static func _add_cyl(parent: Node3D, node_name: String, top_r: float, bot_r: float, h: float, pos: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO, segs: int = 12) -> MeshInstance3D:
	var cm := CylinderMesh.new()
	cm.top_radius = top_r
	cm.bottom_radius = bot_r
	cm.height = h
	cm.radial_segments = segs
	return _add_mesh_node(parent, node_name, cm, mat, pos, rot_deg)


static func _add_cone(parent: Node3D, node_name: String, r: float, h: float, pos: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO, segs: int = 7) -> MeshInstance3D:
	var cm := CylinderMesh.new()
	cm.top_radius = 0.002 * maxf(0.1, h)
	cm.bottom_radius = r
	cm.height = h
	cm.radial_segments = segs
	return _add_mesh_node(parent, node_name, cm, mat, pos, rot_deg)


static func _add_sphere(parent: Node3D, node_name: String, r: float, scl: Vector3, pos: Vector3, mat: Material, rings: int = 8, segs: int = 12) -> MeshInstance3D:
	var sm := SphereMesh.new()
	sm.radius = r
	sm.height = r * 2.0
	sm.rings = rings
	sm.radial_segments = segs
	var mi: MeshInstance3D = _add_mesh_node(parent, node_name, sm, mat, pos)
	mi.scale = scl
	return mi


static func _commit_surface_tool(st: SurfaceTool, smooth: bool = true) -> ArrayMesh:
	if smooth:
		st.generate_normals()
	return st.commit()


static func _eval_shape_mod(shape_mode: String, theta: float) -> float:
	if shape_mode == "chest_muscle":
		var front_f: float = maxf(0.0, -sin(theta))
		var back_f: float = maxf(0.0, sin(theta))
		var pec: float = front_f * absf(cos(theta)) * 0.14
		var sternum: float = -pow(maxf(0.0, 1.0 - absf(cos(theta)) * 5.0), 2.0) * front_f * 0.08
		var scap: float = back_f * absf(cos(theta)) * 0.11
		var spine_furrow: float = -pow(maxf(0.0, 1.0 - absf(cos(theta)) * 6.0), 2.0) * back_f * 0.07
		return 1.0 + pec + sternum + scap + spine_furrow
	elif shape_mode == "abs":
		var front_a: float = maxf(0.0, -sin(theta))
		var alba: float = -pow(maxf(0.0, 1.0 - absf(cos(theta)) * 6.0), 2.0) * front_a * 0.06
		var rectus: float = front_a * pow(absf(cos(theta)), 0.7) * 0.08
		var oblique: float = pow(absf(cos(theta)), 3.0) * 0.06
		return 1.0 + alba + rectus + oblique
	elif shape_mode == "limb_muscle":
		return 1.0 + sin(theta * 2.0) * 0.04 + cos(theta * 4.0) * 0.015
	return 1.0


static func _add_loft(
	parent: Node3D,
	node_name: String,
	rings: Array,
	mat: Material,
	segs: int = 16,
	pos: Vector3 = Vector3.ZERO,
	rot_deg: Vector3 = Vector3.ZERO,
	cap_bottom: bool = true,
	cap_top: bool = true,
	shape_mode: String = ""
) -> MeshInstance3D:
	## Her halka Dictionary: {"y": float, "rx": float, "rz": float, "ox": float, "oz": float, "front": float, "back": float}
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)

	var ring_count: int = rings.size()
	var verts: Array = []
	var uvs: Array = []
	for r in range(ring_count):
		var ring: Dictionary = rings[r]
		var ry: float = float(ring.get("y", 0.0))
		var rx: float = float(ring.get("rx", 0.1))
		var rz: float = float(ring.get("rz", 0.1))
		var ox: float = float(ring.get("ox", 0.0))
		var oz: float = float(ring.get("oz", 0.0))
		var front_m: float = float(ring.get("front", 1.0))
		var back_m: float = float(ring.get("back", 1.0))
		var v: float = float(r) / float(maxi(1, ring_count - 1))
		var row_v: Array[Vector3] = []
		var row_uv: Array[Vector2] = []
		for s in range(segs + 1):
			var u: float = float(s) / float(segs)
			var theta: float = u * TAU
			var cx: float = cos(theta)
			var sz: float = sin(theta)
			var zm: float = front_m if sz < 0.0 else back_m
			var mod: float = _eval_shape_mod(shape_mode, theta)
			row_v.append(Vector3(ox + cx * rx * mod, ry, oz + sz * rz * zm * mod))
			row_uv.append(Vector2(u, v))
		verts.append(row_v)
		uvs.append(row_uv)

	var ascending: bool = true
	if ring_count >= 2:
		var y0: float = float(rings[0].get("y", 0.0))
		var y1: float = float(rings[ring_count - 1].get("y", 0.0))
		ascending = y1 >= y0

	for r in range(ring_count - 1):
		var r0: Array = verts[r]
		var r1: Array = verts[r + 1]
		var uv0: Array = uvs[r]
		var uv1: Array = uvs[r + 1]
		for s in range(segs):
			var a: Vector3 = r0[s]
			var b: Vector3 = r0[s + 1]
			var c: Vector3 = r1[s]
			var d: Vector3 = r1[s + 1]
			# Godot 4 SurfaceTool: ön yüz saat yönü (CW)!
			if ascending:
				st.set_uv(uv0[s]); st.add_vertex(a)
				st.set_uv(uv0[s + 1]); st.add_vertex(b)
				st.set_uv(uv1[s]); st.add_vertex(c)
				st.set_uv(uv0[s + 1]); st.add_vertex(b)
				st.set_uv(uv1[s + 1]); st.add_vertex(d)
				st.set_uv(uv1[s]); st.add_vertex(c)
			else:
				st.set_uv(uv0[s]); st.add_vertex(a)
				st.set_uv(uv1[s]); st.add_vertex(c)
				st.set_uv(uv0[s + 1]); st.add_vertex(b)
				st.set_uv(uv0[s + 1]); st.add_vertex(b)
				st.set_uv(uv1[s]); st.add_vertex(c)
				st.set_uv(uv1[s + 1]); st.add_vertex(d)

	if cap_bottom and ring_count >= 1:
		var f: Dictionary = rings[0]
		var center_b := Vector3(float(f.get("ox", 0.0)), float(f.get("y", 0.0)), float(f.get("oz", 0.0)))
		var rb: Array = verts[0]
		for s in range(segs):
			st.set_uv(Vector2(0.5, 0.5)); st.add_vertex(center_b)
			if ascending:
				st.set_uv(Vector2(1.0, 0.0)); st.add_vertex(rb[s + 1])
				st.set_uv(Vector2(0.0, 0.0)); st.add_vertex(rb[s])
			else:
				st.set_uv(Vector2(0.0, 0.0)); st.add_vertex(rb[s])
				st.set_uv(Vector2(1.0, 0.0)); st.add_vertex(rb[s + 1])

	if cap_top and ring_count >= 1:
		var l: Dictionary = rings[ring_count - 1]
		var center_t := Vector3(float(l.get("ox", 0.0)), float(l.get("y", 0.0)), float(l.get("oz", 0.0)))
		var rt: Array = verts[ring_count - 1]
		for s in range(segs):
			st.set_uv(Vector2(0.5, 0.5)); st.add_vertex(center_t)
			if ascending:
				st.set_uv(Vector2(0.0, 1.0)); st.add_vertex(rt[s])
				st.set_uv(Vector2(1.0, 1.0)); st.add_vertex(rt[s + 1])
			else:
				st.set_uv(Vector2(1.0, 1.0)); st.add_vertex(rt[s + 1])
				st.set_uv(Vector2(0.0, 1.0)); st.add_vertex(rt[s])

	return _add_mesh_node(parent, node_name, _commit_surface_tool(st, true), mat, pos, rot_deg)


static func _add_draped_panel(
	parent: Node3D,
	node_name: String,
	top_w: float,
	bot_w: float,
	height: float,
	thick: float,
	curve_back: float,
	arch_depth: float,
	mat: Material,
	pos: Vector3 = Vector3.ZERO,
	rot_deg: Vector3 = Vector3.ZERO,
	rows: int = 4,
	cols: int = 6
) -> MeshInstance3D:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)

	var outer: Array = []
	var inner: Array = []
	var uvs: Array = []
	for r in range(rows + 1):
		var t: float = float(r) / float(rows)
		var y: float = -t * height
		var w: float = lerpf(top_w, bot_w, pow(t, 0.92))
		var sag: float = pow(t, 1.4) * curve_back
		var ro: Array[Vector3] = []
		var ri: Array[Vector3] = []
		var ruv: Array[Vector2] = []
		for c in range(cols + 1):
			var u: float = float(c) / float(cols)
			var xn: float = u * 2.0 - 1.0
			var x: float = xn * w * 0.5
			var arch: float = (1.0 - xn * xn) * arch_depth * (0.4 + t * 0.6)
			var ripple: float = sin(u * PI * 3.0) * 0.008 * t
			var z: float = sag + arch + ripple
			ro.append(Vector3(x, y, z + thick * 0.5))
			ri.append(Vector3(x, y, z - thick * 0.5))
			ruv.append(Vector2(u, t))
		outer.append(ro)
		inner.append(ri)
		uvs.append(ruv)

	for r in range(rows):
		for c in range(cols):
			# Godot 4 CW ön yüz (+Z dış)
			var a0: Vector3 = outer[r][c]
			var b0: Vector3 = outer[r][c + 1]
			var c0: Vector3 = outer[r + 1][c]
			var d0: Vector3 = outer[r + 1][c + 1]
			st.set_uv(uvs[r][c]); st.add_vertex(a0)
			st.set_uv(uvs[r][c + 1]); st.add_vertex(b0)
			st.set_uv(uvs[r + 1][c]); st.add_vertex(c0)
			st.set_uv(uvs[r][c + 1]); st.add_vertex(b0)
			st.set_uv(uvs[r + 1][c + 1]); st.add_vertex(d0)
			st.set_uv(uvs[r + 1][c]); st.add_vertex(c0)

			# Godot 4 CW iç yüz (-Z dış)
			var a1: Vector3 = inner[r][c]
			var b1: Vector3 = inner[r][c + 1]
			var c1: Vector3 = inner[r + 1][c]
			var d1: Vector3 = inner[r + 1][c + 1]
			st.set_uv(uvs[r][c]); st.add_vertex(a1)
			st.set_uv(uvs[r + 1][c]); st.add_vertex(c1)
			st.set_uv(uvs[r][c + 1]); st.add_vertex(b1)
			st.set_uv(uvs[r][c + 1]); st.add_vertex(b1)
			st.set_uv(uvs[r + 1][c]); st.add_vertex(c1)
			st.set_uv(uvs[r + 1][c + 1]); st.add_vertex(d1)

	# Yan, üst ve alt kenarları kapat (CW dışa bakan)
	for r in range(rows):
		st.set_uv(uvs[r][0]); st.add_vertex(outer[r][0])
		st.set_uv(uvs[r + 1][0]); st.add_vertex(outer[r + 1][0])
		st.set_uv(uvs[r][0]); st.add_vertex(inner[r][0])
		st.set_uv(uvs[r + 1][0]); st.add_vertex(outer[r + 1][0])
		st.set_uv(uvs[r + 1][0]); st.add_vertex(inner[r + 1][0])
		st.set_uv(uvs[r][0]); st.add_vertex(inner[r][0])

		st.set_uv(uvs[r][cols]); st.add_vertex(outer[r][cols])
		st.set_uv(uvs[r][cols]); st.add_vertex(inner[r][cols])
		st.set_uv(uvs[r + 1][cols]); st.add_vertex(outer[r + 1][cols])
		st.set_uv(uvs[r][cols]); st.add_vertex(inner[r][cols])
		st.set_uv(uvs[r + 1][cols]); st.add_vertex(inner[r + 1][cols])
		st.set_uv(uvs[r + 1][cols]); st.add_vertex(outer[r + 1][cols])

	for c in range(cols):
		st.set_uv(uvs[0][c]); st.add_vertex(outer[0][c])
		st.set_uv(uvs[0][c]); st.add_vertex(inner[0][c])
		st.set_uv(uvs[0][c + 1]); st.add_vertex(outer[0][c + 1])
		st.set_uv(uvs[0][c + 1]); st.add_vertex(outer[0][c + 1])
		st.set_uv(uvs[0][c]); st.add_vertex(inner[0][c])
		st.set_uv(uvs[0][c + 1]); st.add_vertex(inner[0][c + 1])

		st.set_uv(uvs[rows][c]); st.add_vertex(outer[rows][c])
		st.set_uv(uvs[rows][c + 1]); st.add_vertex(outer[rows][c + 1])
		st.set_uv(uvs[rows][c]); st.add_vertex(inner[rows][c])
		st.set_uv(uvs[rows][c + 1]); st.add_vertex(outer[rows][c + 1])
		st.set_uv(uvs[rows][c + 1]); st.add_vertex(inner[rows][c + 1])
		st.set_uv(uvs[rows][c]); st.add_vertex(inner[rows][c])

	return _add_mesh_node(parent, node_name, _commit_surface_tool(st, true), mat, pos, rot_deg)


static func _add_curved_spike(
	parent: Node3D,
	node_name: String,
	base_rx: float,
	base_rz: float,
	length: float,
	curve_x: float,
	curve_z: float,
	mat: Material,
	pos: Vector3 = Vector3.ZERO,
	rot_deg: Vector3 = Vector3.ZERO,
	segs: int = 6,
	rings: int = 4
) -> MeshInstance3D:
	var loft: Array = []
	for i in range(rings + 1):
		var t: float = float(i) / float(rings)
		var taper: float = maxf(0.03, pow(1.0 - t, 1.15))
		loft.append({
			"y": -t * length,
			"rx": base_rx * taper,
			"rz": base_rz * taper,
			"ox": t * t * curve_x,
			"oz": t * t * curve_z,
		})
	return _add_loft(parent, node_name, loft, mat, segs, pos, rot_deg)


static func _add_hand_mesh(parent: Node3D, node_name: String, w: float, h: float, d: float, mat: Material, segs: int = 10) -> MeshInstance3D:
	return _add_loft(parent, node_name, [
		{"y": 0.0, "rx": w * 0.40, "rz": d * 0.38},
		{"y": -h * 0.35, "rx": w * 0.52, "rz": d * 0.46, "front": 1.05},
		{"y": -h * 0.78, "rx": w * 0.50, "rz": d * 0.42},
		{"y": -h, "rx": w * 0.34, "rz": d * 0.28},
	], mat, segs)


static func _add_snap_blade(
	parent: Node3D,
	node_name: String,
	length: float,
	spine_h: float,
	spine_w: float,
	mat: Material,
	pos: Vector3 = Vector3.ZERO
) -> MeshInstance3D:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)

	# Uzunlukla orantılı istasyonlar: kısa yedek bıçaklar / kın boynu asla dışarı taşmaz
	var stations: Array = [
		{"z": 0.0, "top": spine_h * 0.60, "bot": -spine_h * 0.45, "w": spine_w},
		{"z": -length * 0.30, "top": spine_h * 0.56, "bot": -spine_h * 0.46, "w": spine_w * 0.94},
		{"z": -length * 0.62, "top": spine_h * 0.50, "bot": -spine_h * 0.46, "w": spine_w * 0.85},
		{"z": -length * 0.88, "top": spine_h * 0.42, "bot": -spine_h * 0.42, "w": spine_w * 0.68},
		{"z": -length * 0.99, "top": spine_h * 0.22, "bot": -spine_h * 0.05, "w": minf(spine_w * 0.14, 0.003)},
	]
	var rows: Array = []
	for sc in stations:
		var hw: float = float(sc["w"]) * 0.5
		var ty: float = float(sc["top"])
		var by: float = float(sc["bot"])
		var my: float = by + (ty - by) * 0.58
		var sz: float = float(sc["z"])
		rows.append([
			Vector3(-hw, ty, sz),
			Vector3(hw, ty, sz),
			Vector3(hw * 1.15, my, sz),
			Vector3(0.0, by, sz),
			Vector3(-hw * 1.15, my, sz),
		])
	for i in range(rows.size() - 1):
		var r0: Array = rows[i]
		var r1: Array = rows[i + 1]
		var v0: float = float(i) / float(maxi(1, rows.size() - 1))
		var v1: float = float(i + 1) / float(maxi(1, rows.size() - 1))
		for k in range(5):
			var kn: int = (k + 1) % 5
			var u0: float = float(k) / 5.0
			var u1: float = float(k + 1) / 5.0
			# Godot 4 CW ön yüz
			st.set_uv(Vector2(u0, v0)); st.add_vertex(r0[k])
			st.set_uv(Vector2(u0, v1)); st.add_vertex(r1[k])
			st.set_uv(Vector2(u1, v0)); st.add_vertex(r0[kn])
			st.set_uv(Vector2(u1, v0)); st.add_vertex(r0[kn])
			st.set_uv(Vector2(u0, v1)); st.add_vertex(r1[k])
			st.set_uv(Vector2(u1, v1)); st.add_vertex(r1[kn])

	# Kabza dibi kapağını kapat (+Z dış)
	var first_r: Array = rows[0]
	var base_c := Vector3(0.0, float(stations[0]["top"]) * 0.5 + float(stations[0]["bot"]) * 0.5, float(stations[0]["z"]))
	for k in range(5):
		var kn: int = (k + 1) % 5
		st.set_uv(Vector2(0.5, 0.5)); st.add_vertex(base_c)
		st.set_uv(Vector2(float(k) / 5.0, 0.0)); st.add_vertex(first_r[k])
		st.set_uv(Vector2(float(k + 1) / 5.0, 0.0)); st.add_vertex(first_r[kn])

	var tip := Vector3(0.0, spine_h * 0.14, -length * 1.09)
	var last_r: Array = rows[rows.size() - 1]
	for k in range(5):
		var kn: int = (k + 1) % 5
		st.set_uv(Vector2(float(k) / 5.0, 1.0)); st.add_vertex(last_r[k])
		st.set_uv(Vector2(0.5, 1.0)); st.add_vertex(tip)
		st.set_uv(Vector2(float(k + 1) / 5.0, 1.0)); st.add_vertex(last_r[kn])

	return _add_mesh_node(parent, node_name, _commit_surface_tool(st, true), mat, pos)


static func _build_odm_hand_blade(
	parent: Node3D,
	node_name: String,
	side_sign: float,
	mat_grip: Material,
	mat_gunmetal: Material,
	mat_steel: Material,
	mat_edge: Material,
	mat_notch: Material
) -> Node3D:
	var blade_pivot: Node3D = _add_pivot(parent, node_name, Vector3(0.0, -0.06, -0.025))
	blade_pivot.rotation_degrees = Vector3(-12.0, side_sign * -24.0, 0.0)
	blade_pivot.set_meta("base_rot_deg", blade_pivot.rotation_degrees)
	blade_pivot.set_meta("base_pos", blade_pivot.position)

	_add_loft(blade_pivot, "Grip", [
		{"y": -0.032, "rx": 0.021, "rz": 0.12},
		{"y": 0.0, "rx": 0.026, "rz": 0.128},
		{"y": 0.034, "rx": 0.022, "rz": 0.12},
	], mat_grip, 8, Vector3(0.0, 0.0, -0.025))
	_add_box(blade_pivot, "TriggerLever", Vector3(0.018, 0.058, 0.14), Vector3(0.0, -0.044, -0.078), mat_gunmetal, Vector3(16.0, 0.0, 0.0))
	_add_loft(blade_pivot, "Guard", [
		{"y": -0.055, "rx": 0.036, "rz": 0.02},
		{"y": 0.0, "rx": 0.05, "rz": 0.024},
		{"y": 0.055, "rx": 0.038, "rz": 0.02},
	], mat_gunmetal, 8, Vector3(0.0, 0.008, -0.145))
	_add_cyl(blade_pivot, "BrakeArm", 0.012, 0.014, 0.18, Vector3(side_sign * 0.034, 0.044, -0.045), mat_steel, Vector3(90.0, 0.0, 0.0), 8)
	_add_sphere(blade_pivot, "Pommel", 0.032, Vector3(0.85, 1.05, 0.72), Vector3(0.0, 0.0, 0.10), mat_steel, 8, 10)

	# Gerçek elmas kesitli, sivri uçlu çelik üçgen bıçak (6 kırılabilir çentikli!)
	_add_snap_blade(blade_pivot, "BladeCore", 1.06, 0.084, 0.024, mat_steel, Vector3(0.0, 0.0, -0.145))
	_add_snap_blade(blade_pivot, "BladeEdge", 1.055, 0.024, 0.014, mat_edge, Vector3(0.0, -0.028, -0.145))
	for ni in range(6):
		var nz: float = -0.28 - float(ni) * 0.145
		_add_box(blade_pivot, "SnapNotch_%d" % ni, Vector3(0.029, 0.068, 0.008), Vector3(0.0, 0.008, nz), mat_notch, Vector3(14.0, 0.0, 0.0))

	return blade_pivot


static func build_scout_rig(hide_built_in_gear: bool = false) -> Node3D:
	var root := Node3D.new()
	root.name = "ProceduralRig"

	var jacket_tex: Texture2D = TITAN_MATERIALS._load_texture(TITAN_MATERIALS.SCOUT_JACKET_TEX_PATH)
	var mat_jacket := _make_mat(Color(0.51, 0.33, 0.19), 0.78, 0.04, 0.24)
	if jacket_tex != null:
		mat_jacket.albedo_color = Color.WHITE
		mat_jacket.albedo_texture = jacket_tex
		mat_jacket.uv1_triplanar = true
		mat_jacket.uv1_scale = Vector3(2.2, 2.2, 2.2)

	var mat_shirt := _make_mat(Color(0.91, 0.88, 0.82), 0.86)
	var mat_pants := _make_mat(Color(0.92, 0.90, 0.85), 0.86)
	var mat_leather := _make_mat(Color(0.23, 0.14, 0.09), 0.56, 0.06)
	var mat_boot := _make_mat(Color(0.18, 0.11, 0.08), 0.50, 0.08)
	var mat_cloak := _make_mat(Color(0.11, 0.39, 0.25), 0.84, 0.0, 0.24)
	var mat_emblem := _make_mat(Color(0.95, 0.97, 0.98), 0.65)
	var mat_emblem_blue := _make_mat(Color(0.13, 0.29, 0.48), 0.65)
	var mat_skin := _make_mat(Color(0.94, 0.76, 0.63), 0.66, 0.0, 0.20)
	var mat_hair := _make_mat(Color(0.15, 0.10, 0.07), 0.72)
	var mat_eye_white := _make_mat(Color(0.97, 0.98, 0.99), 0.25)
	var mat_eye_iris := _make_mat(Color(0.12, 0.60, 0.45), 0.16)
	var mat_steel := _make_mat(Color(0.89, 0.93, 0.98), 0.14, 0.95, 0.55)
	var mat_edge := _make_mat(Color(0.96, 0.99, 1.0), 0.08, 0.98, 0.70, Color(0.66, 0.86, 0.98), 0.32)
	var mat_notch := _make_mat(Color(0.24, 0.28, 0.33), 0.38, 0.75, 0.10)
	var mat_gunmetal := _make_mat(Color(0.28, 0.31, 0.36), 0.32, 0.82, 0.30)
	var mat_grip := _make_mat(Color(0.11, 0.12, 0.14), 0.50, 0.48)

	# Hips root (y = 0.84 m; ayaklar y = 0.00 m exact)
	var hips: Node3D = _add_pivot(root, "Hips", Vector3(0.0, 0.84, 0.0))
	_add_loft(hips, "PelvisMesh", [
		{"y": -0.07, "rx": 0.155, "rz": 0.098, "back": 1.15},
		{"y": 0.02, "rx": 0.168, "rz": 0.108, "back": 1.18},
		{"y": 0.09, "rx": 0.152, "rz": 0.095},
	], mat_pants, 14)
	_add_loft(hips, "WaistBelt", [
		{"y": 0.052, "rx": 0.172, "rz": 0.112},
		{"y": 0.108, "rx": 0.168, "rz": 0.108},
	], mat_leather, 14)
	_add_box(hips, "BeltBuckle", Vector3(0.068, 0.056, 0.032), Vector3(0.0, 0.08, -0.108), mat_steel)

	# Kıvrımlı deri bel etek panelleri
	var skirt_l: Node3D = _add_pivot(hips, "SkirtL", Vector3(-0.145, 0.065, 0.0))
	_add_draped_panel(skirt_l, "SkirtMeshL", 0.18, 0.24, 0.21, 0.018, 0.01, 0.02, mat_leather, Vector3(-0.015, 0.0, 0.0), Vector3(0.0, -90.0, -10.0), 3, 4)
	var skirt_r: Node3D = _add_pivot(hips, "SkirtR", Vector3(0.145, 0.065, 0.0))
	_add_draped_panel(skirt_r, "SkirtMeshR", 0.18, 0.24, 0.21, 0.018, 0.01, 0.02, mat_leather, Vector3(0.015, 0.0, 0.0), Vector3(0.0, 90.0, 10.0), 3, 4)

	# Şekillendirilmiş bel -> gövde -> atletik V-göğüs
	var waist: Node3D = _add_pivot(hips, "Waist", Vector3(0.0, 0.09, 0.0))
	_add_loft(waist, "WaistShirt", [
		{"y": -0.01, "rx": 0.148, "rz": 0.096},
		{"y": 0.06, "rx": 0.138, "rz": 0.090},
		{"y": 0.11, "rx": 0.150, "rz": 0.096},
	], mat_shirt, 14)

	var torso: Node3D = _add_pivot(waist, "Torso", Vector3(0.0, 0.09, 0.0))
	_add_loft(torso, "ShirtMid", [
		{"y": -0.01, "rx": 0.150, "rz": 0.095},
		{"y": 0.08, "rx": 0.165, "rz": 0.105, "front": 1.08},
		{"y": 0.13, "rx": 0.175, "rz": 0.110},
	], mat_shirt, 14)
	_add_box(torso, "ChestStrapL", Vector3(0.036, 0.26, 0.222), Vector3(-0.075, 0.08, 0.0), mat_leather, Vector3(0.0, 0.0, -14.0))
	_add_box(torso, "ChestStrapR", Vector3(0.036, 0.26, 0.222), Vector3(0.075, 0.08, 0.0), mat_leather, Vector3(0.0, 0.0, 14.0))

	var chest: Node3D = _add_pivot(torso, "Chest", Vector3(0.0, 0.11, 0.0))
	_add_loft(chest, "JacketBody", [
		{"y": -0.03, "rx": 0.178, "rz": 0.112},
		{"y": 0.08, "rx": 0.205, "rz": 0.124, "front": 1.12},
		{"y": 0.20, "rx": 0.220, "rz": 0.120, "front": 1.06, "back": 1.10},
		{"y": 0.255, "rx": 0.155, "rz": 0.095},
	], mat_jacket, 14)
	var mat_brass := _make_mat(Color(0.84, 0.67, 0.30), 0.30, 0.86, 0.35)
	_add_draped_panel(chest, "ShirtFront", 0.115, 0.07, 0.23, 0.018, 0.0, 0.008, mat_shirt, Vector3(0.0, 0.22, -0.128), Vector3(0.0, 180.0, 0.0), 3, 4)
	_add_loft(chest, "CravatAscot", [
		{"y": 0.16, "rx": 0.032, "rz": 0.024},
		{"y": 0.235, "rx": 0.056, "rz": 0.038},
		{"y": 0.268, "rx": 0.044, "rz": 0.030},
	], mat_shirt, 12, Vector3(0.0, 0.0, -0.118))
	_add_box(chest, "LapelL", Vector3(0.048, 0.16, 0.016), Vector3(-0.078, 0.16, -0.128), mat_jacket, Vector3(0.0, 16.0, 18.0))
	_add_box(chest, "LapelR", Vector3(0.048, 0.16, 0.016), Vector3(0.078, 0.16, -0.128), mat_jacket, Vector3(0.0, -16.0, -18.0))
	_add_sphere(chest, "ChestBtnL", 0.011, Vector3.ONE, Vector3(-0.054, 0.11, -0.136), mat_brass, 6, 8)
	_add_sphere(chest, "ChestBtnR", 0.011, Vector3.ONE, Vector3(0.054, 0.11, -0.136), mat_brass, 6, 8)
	_add_loft(chest, "Collar", [
		{"y": 0.24, "rx": 0.115, "rz": 0.096},
		{"y": 0.29, "rx": 0.098, "rz": 0.086},
	], mat_jacket, 16)
	_add_box(chest, "BackWingsBadge", Vector3(0.12, 0.13, 0.016), Vector3(0.0, 0.12, 0.126), mat_emblem)

	# 3 PARÇALI KIVRIMLI KUMAŞ KEŞİF BİRLİĞİ PELERİNİ (yüksek üçgen yoğunluğu, ODM türbininin üzerinden akıcı dökülür!)
	var cape_upper: Node3D = _add_pivot(chest, "CapeUpper", Vector3(0.0, 0.255, 0.185))
	_add_loft(cape_upper, "CapeMantle", [
		{"y": -0.06, "rx": 0.255, "rz": 0.11, "oz": -0.065},
		{"y": 0.015, "rx": 0.230, "rz": 0.105, "oz": -0.070},
		{"y": 0.05, "rx": 0.135, "rz": 0.08, "oz": -0.075},
	], mat_cloak, 18)
	_add_sphere(cape_upper, "CapeClasp", 0.020, Vector3(1.2, 0.9, 0.55), Vector3(0.0, -0.008, -0.295), mat_brass, 8, 10)
	_add_draped_panel(cape_upper, "CapeUpperMesh", 0.46, 0.51, 0.28, 0.022, 0.03, 0.045, mat_cloak, Vector3(0.0, -0.01, 0.01), Vector3.ZERO, 6, 12)
	var cape_mid: Node3D = _add_pivot(cape_upper, "CapeMid", Vector3(0.0, -0.245, 0.036))
	_add_draped_panel(cape_mid, "CapeMidMesh", 0.51, 0.57, 0.28, 0.020, 0.03, 0.050, mat_cloak, Vector3.ZERO, Vector3.ZERO, 6, 12)
	_add_box(cape_mid, "CapeEmblemWhite", Vector3(0.14, 0.15, 0.012), Vector3(0.0, -0.11, 0.062), mat_emblem)
	_add_box(cape_mid, "CapeEmblemBlue", Vector3(0.09, 0.11, 0.012), Vector3(-0.012, -0.105, 0.068), mat_emblem_blue, Vector3(0.0, 0.0, 8.0))
	var cape_lower: Node3D = _add_pivot(cape_mid, "CapeLower", Vector3(0.0, -0.245, 0.028))
	_add_draped_panel(cape_lower, "CapeLowerMesh", 0.57, 0.64, 0.29, 0.018, 0.035, 0.055, mat_cloak, Vector3.ZERO, Vector3.ZERO, 6, 12)

	# Boyun ve oval şekillendirilmiş anime kafa (hair top = 1.75 m exact)
	var neck: Node3D = _add_pivot(chest, "Neck", Vector3(0.0, 0.27, 0.0))
	_add_loft(neck, "NeckMesh", [
		{"y": -0.01, "rx": 0.066, "rz": 0.062},
		{"y": 0.055, "rx": 0.055, "rz": 0.052},
		{"y": 0.11, "rx": 0.058, "rz": 0.056},
	], mat_skin, 16)

	var head: Node3D = _add_pivot(neck, "Head", Vector3(0.0, 0.095, 0.0))
	var mat_hair_dark: StandardMaterial3D = _make_mat(Color(0.10, 0.07, 0.06), 0.48, 0.08)
	var mat_eren_hair: StandardMaterial3D = _make_mat(Color(0.16, 0.11, 0.09), 0.44, 0.10)
	var mat_eren_iris: StandardMaterial3D = _make_mat(Color(0.12, 0.78, 0.60), 0.14, 0.08, null, Vector3.ONE, Color(0.06, 0.42, 0.34), 0.32)
	_add_loft(head, "HeadSculpt", [
		{"y": -0.018, "rx": 0.036, "rz": 0.052, "oz": -0.025},
		{"y": 0.014, "rx": 0.068, "rz": 0.080, "oz": -0.016, "front": 1.07},
		{"y": 0.052, "rx": 0.095, "rz": 0.102, "oz": -0.008, "front": 1.06},
		{"y": 0.096, "rx": 0.112, "rz": 0.116, "oz": -0.002, "front": 1.05},
		{"y": 0.144, "rx": 0.117, "rz": 0.121, "front": 1.03},
		{"y": 0.194, "rx": 0.112, "rz": 0.118},
		{"y": 0.232, "rx": 0.086, "rz": 0.095},
		{"y": 0.254, "rx": 0.036, "rz": 0.042},
	], mat_skin, 28)
	_add_sphere(head, "EarL", 0.025, Vector3(0.42, 1.18, 0.78), Vector3(-0.113, 0.104, 0.012), mat_skin, 8, 10)
	_add_sphere(head, "EarR", 0.025, Vector3(0.42, 1.18, 0.78), Vector3(0.113, 0.104, 0.012), mat_skin, 8, 10)
	_add_curved_spike(head, "Nose", 0.011, 0.017, 0.050, 0.0, -0.021, mat_skin, Vector3(0.0, 0.118, -0.117), Vector3(12.0, 0.0, 0.0), 8, 4)
	_add_sphere(head, "EyeWL", 0.029, Vector3(1.12, 0.76, 0.56), Vector3(-0.048, 0.110, -0.100), mat_eye_white, 12, 16)
	_add_sphere(head, "EyeWR", 0.029, Vector3(1.12, 0.76, 0.56), Vector3(0.048, 0.110, -0.100), mat_eye_white, 12, 16)
	_add_sphere(head, "EyeIrisL", 0.016, Vector3(0.92, 1.0, 0.45), Vector3(-0.048, 0.110, -0.118), mat_eren_iris, 10, 14)
	_add_sphere(head, "EyeIrisR", 0.016, Vector3(0.92, 1.0, 0.45), Vector3(0.048, 0.110, -0.118), mat_eren_iris, 10, 14)
	_add_curved_spike(head, "LashL", 0.0065, 0.011, 0.064, -0.005, 0.009, mat_hair_dark, Vector3(-0.018, 0.128, -0.118), Vector3(0.0, 12.0, 94.0), 8, 4)
	_add_curved_spike(head, "LashR", 0.0065, 0.011, 0.064, 0.005, 0.009, mat_hair_dark, Vector3(0.018, 0.128, -0.118), Vector3(0.0, -12.0, -94.0), 8, 4)
	_add_curved_spike(head, "BrowL", 0.0055, 0.0085, 0.066, 0.008, 0.008, mat_hair_dark, Vector3(-0.016, 0.146, -0.120), Vector3(0.0, 12.0, 105.0), 8, 4)
	_add_curved_spike(head, "BrowR", 0.0055, 0.0085, 0.066, -0.008, 0.008, mat_hair_dark, Vector3(0.016, 0.146, -0.120), Vector3(0.0, -12.0, -105.0), 8, 4)

	_add_loft(head, "HairBase", [
		{"y": 0.136, "rx": 0.122, "rz": 0.128, "oz": 0.012, "front": 0.96, "back": 1.09},
		{"y": 0.184, "rx": 0.136, "rz": 0.141, "oz": 0.012, "front": 1.01, "back": 1.09},
		{"y": 0.228, "rx": 0.128, "rz": 0.134, "oz": 0.012, "front": 1.02, "back": 1.06},
		{"y": 0.262, "rx": 0.094, "rz": 0.102, "oz": 0.012},
		{"y": 0.280, "rx": 0.044, "rz": 0.048, "oz": 0.012},
	], mat_eren_hair, 26)
	var eren_locks: Array = [
		[-0.014, 0.232, -0.106, 0.022, 0.014, 0.112, -0.030, -0.016, 8.0, 18.0, 8.0],
		[-0.038, 0.226, -0.104, 0.028, 0.017, 0.136, -0.036, -0.020, 10.0, 22.0, 12.0],
		[-0.068, 0.218, -0.094, 0.031, 0.019, 0.158, -0.028, -0.018, 8.0, 20.0, 18.0],
		[-0.095, 0.208, -0.072, 0.030, 0.020, 0.172, -0.016, -0.012, 4.0, 13.0, 22.0],
		[0.016, 0.234, -0.107, 0.021, 0.013, 0.106, 0.026, -0.018, 9.0, -15.0, -8.0],
		[0.042, 0.226, -0.103, 0.028, 0.017, 0.138, 0.038, -0.020, 10.0, -22.0, -12.0],
		[0.072, 0.218, -0.092, 0.031, 0.019, 0.160, 0.028, -0.018, 8.0, -19.0, -18.0],
		[0.098, 0.208, -0.070, 0.030, 0.020, 0.174, 0.016, -0.012, 4.0, -12.0, -22.0],
		[-0.108, 0.188, -0.048, 0.023, 0.018, 0.172, 0.014, -0.022, 6.0, 4.0, 12.0],
		[0.108, 0.188, -0.048, 0.023, 0.018, 0.172, -0.014, -0.022, 6.0, -4.0, -12.0],
		[-0.122, 0.194, -0.014, 0.028, 0.024, 0.185, -0.012, -0.008, 2.0, 7.0, 6.0],
		[0.122, 0.194, -0.014, 0.028, 0.024, 0.185, 0.012, -0.008, 2.0, -7.0, -6.0],
		[-0.038, 0.246, -0.042, 0.042, 0.026, 0.135, -0.034, -0.010, -48.0, 36.0, 12.0],
		[0.038, 0.246, -0.042, 0.042, 0.026, 0.135, 0.034, -0.010, -48.0, -36.0, -12.0],
		[-0.068, 0.242, -0.004, 0.046, 0.028, 0.142, -0.028, 0.018, -58.0, 28.0, 10.0],
		[0.068, 0.242, -0.004, 0.046, 0.028, 0.142, 0.028, 0.018, -58.0, -28.0, -10.0],
		[-0.026, 0.248, 0.026, 0.044, 0.030, 0.138, -0.014, 0.026, -68.0, 12.0, 0.0],
		[0.026, 0.248, 0.026, 0.044, 0.030, 0.138, 0.014, 0.026, -68.0, -12.0, 0.0],
	]
	for bi in range(eren_locks.size()):
		var b: Array = eren_locks[bi]
		_add_curved_spike(head, "HairLock_%d" % bi, b[3], b[4], b[5], b[6], b[7], mat_eren_hair, Vector3(b[0], b[1], b[2]), Vector3(b[8], b[10], b[9]), 10, 5)

	var hair_back: Node3D = _add_pivot(head, "HairBackPivot", Vector3(0.0, 0.184, 0.098))
	for hi in range(-5, 6):
		var t_h: float = float(hi) / 5.0
		_add_curved_spike(hair_back, "HairBackLock_%d" % (hi + 5), 0.026, 0.021, 0.155 + (1.0 - absf(t_h)) * 0.032, t_h * 0.024, 0.030 + absf(t_h) * 0.010, mat_eren_hair, Vector3(float(hi) * 0.021, 0.008 - absf(t_h) * 0.012, -absf(t_h) * 0.014), Vector3(-8.0, 0.0, t_h * 8.0), 9, 5)

	# Kollar: Köprücük -> Yuvarlak Omuz -> Şekillendirilmiş Pazu -> Dirsek -> Ön Kol -> El
	var l_clavicle: Node3D = _add_pivot(chest, "LeftClavicle", Vector3(-0.095, 0.22, 0.0))
	_add_loft(l_clavicle, "EpauletL", [{"y": 0.005, "rx": 0.068, "rz": 0.065}, {"y": 0.035, "rx": 0.056, "rz": 0.056}], mat_leather, 10, Vector3(-0.085, 0.018, 0.0))
	var l_shoulder: Node3D = _add_pivot(l_clavicle, "LeftShoulder", Vector3(-0.17, -0.025, 0.0))
	_add_sphere(l_shoulder, "DeltoidL", 0.068, Vector3(1.0, 1.15, 0.96), Vector3(0.0, -0.015, 0.0), mat_jacket, 8, 10)
	_add_loft(l_shoulder, "UpperArmL", [{"y": 0.0, "rx": 0.062, "rz": 0.060}, {"y": -0.13, "rx": 0.056, "rz": 0.058, "front": 1.08}, {"y": -0.255, "rx": 0.046, "rz": 0.048}], mat_jacket, 12)
	var l_elbow: Node3D = _add_pivot(l_shoulder, "LeftElbow", Vector3(0.0, -0.255, 0.0))
	_add_sphere(l_elbow, "ElbowCapL", 0.048, Vector3(0.95, 0.90, 0.95), Vector3.ZERO, mat_jacket, 6, 8)
	_add_loft(l_elbow, "ForearmL", [{"y": 0.0, "rx": 0.050, "rz": 0.052}, {"y": -0.10, "rx": 0.046, "rz": 0.046}, {"y": -0.22, "rx": 0.038, "rz": 0.038}], mat_jacket, 12)
	_add_loft(l_elbow, "CuffL", [{"y": -0.175, "rx": 0.050, "rz": 0.048}, {"y": -0.22, "rx": 0.044, "rz": 0.042}], mat_leather, 10)
	var l_wrist: Node3D = _add_pivot(l_elbow, "LeftWrist", Vector3(0.0, -0.225, 0.0))
	_add_hand_mesh(l_wrist, "HandL", 0.088, 0.105, 0.082, mat_skin)

	var r_clavicle: Node3D = _add_pivot(chest, "RightClavicle", Vector3(0.095, 0.22, 0.0))
	_add_loft(r_clavicle, "EpauletR", [{"y": 0.005, "rx": 0.068, "rz": 0.065}, {"y": 0.035, "rx": 0.056, "rz": 0.056}], mat_leather, 10, Vector3(0.085, 0.018, 0.0))
	var r_shoulder: Node3D = _add_pivot(r_clavicle, "RightShoulder", Vector3(0.17, -0.025, 0.0))
	_add_sphere(r_shoulder, "DeltoidR", 0.068, Vector3(1.0, 1.15, 0.96), Vector3(0.0, -0.015, 0.0), mat_jacket, 8, 10)
	_add_loft(r_shoulder, "UpperArmR", [{"y": 0.0, "rx": 0.062, "rz": 0.060}, {"y": -0.13, "rx": 0.056, "rz": 0.058, "front": 1.08}, {"y": -0.255, "rx": 0.046, "rz": 0.048}], mat_jacket, 12)
	var r_elbow: Node3D = _add_pivot(r_shoulder, "RightElbow", Vector3(0.0, -0.255, 0.0))
	_add_sphere(r_elbow, "ElbowCapR", 0.048, Vector3(0.95, 0.90, 0.95), Vector3.ZERO, mat_jacket, 6, 8)
	_add_loft(r_elbow, "ForearmR", [{"y": 0.0, "rx": 0.050, "rz": 0.052}, {"y": -0.10, "rx": 0.046, "rz": 0.046}, {"y": -0.22, "rx": 0.038, "rz": 0.038}], mat_jacket, 12)
	_add_loft(r_elbow, "CuffR", [{"y": -0.175, "rx": 0.050, "rz": 0.048}, {"y": -0.22, "rx": 0.044, "rz": 0.042}], mat_leather, 10)
	var r_wrist: Node3D = _add_pivot(r_elbow, "RightWrist", Vector3(0.0, -0.225, 0.0))
	_add_hand_mesh(r_wrist, "HandR", 0.088, 0.105, 0.082, mat_skin)

	# Yerleşik ODM ekipmanı (türbin, kınlar, gaz tüpleri, keskin çift bıçak)
	var l_blade_node: Node3D = null
	var r_blade_node: Node3D = null
	var scabbard_l: Node3D = null
	var scabbard_r: Node3D = null
	var sheathed_hilt_l: Node3D = null
	var sheathed_hilt_r: Node3D = null
	if not hide_built_in_gear:
		var od_core: Node3D = _add_pivot(torso, "ODMCore", Vector3(0.0, 0.02, 0.14))
		_add_loft(od_core, "TurbineBody", [{"y": -0.07, "rx": 0.13, "rz": 0.06}, {"y": 0.0, "rx": 0.145, "rz": 0.072}, {"y": 0.07, "rx": 0.12, "rz": 0.055}], mat_gunmetal, 12)
		_add_cyl(od_core, "NozzleL", 0.026, 0.046, 0.14, Vector3(-0.082, -0.02, 0.082), mat_steel, Vector3(90.0, 0.0, 0.0))
		_add_cyl(od_core, "NozzleR", 0.026, 0.046, 0.14, Vector3(0.082, -0.02, 0.082), mat_steel, Vector3(90.0, 0.0, 0.0))
		_add_cyl(od_core, "AnchorL", 0.036, 0.036, 0.08, Vector3(-0.185, 0.03, -0.04), mat_steel, Vector3(0.0, 0.0, 90.0))
		_add_cyl(od_core, "AnchorR", 0.036, 0.036, 0.08, Vector3(0.185, 0.03, -0.04), mat_steel, Vector3(0.0, 0.0, 90.0))

		for side_i in range(2):
			var sign_x: float = -1.0 if side_i == 0 else 1.0
			var sc: Node3D = _add_pivot(hips, "ScabbardL" if side_i == 0 else "ScabbardR", Vector3(sign_x * 0.255, -0.035, 0.07))
			sc.rotation_degrees = Vector3(-10.0, sign_x * -8.0, sign_x * 8.0)
			_add_loft(sc, "ScabbardShell", [{"y": -0.34, "rx": 0.048, "rz": 0.082}, {"y": 0.0, "rx": 0.056, "rz": 0.102}, {"y": 0.34, "rx": 0.052, "rz": 0.095}], mat_gunmetal, 8, Vector3(0.0, -0.03, 0.08), Vector3(90.0, 0.0, 0.0))
			_add_cyl(sc, "GasCyl", 0.046, 0.046, 0.56, Vector3(sign_x * 0.028, 0.098, 0.10), mat_steel, Vector3(90.0, 0.0, 0.0), 14)
			_add_sphere(sc, "GasCapF", 0.046, Vector3(1.0, 1.0, 0.6), Vector3(sign_x * 0.028, 0.098, -0.18), mat_steel, 8, 12)
			_add_sphere(sc, "GasCapB", 0.046, Vector3(1.0, 1.0, 0.6), Vector3(sign_x * 0.028, 0.098, 0.38), mat_steel, 8, 12)
			_add_box(sc, "SpareSlot", Vector3(0.092, 0.11, 0.055), Vector3(0.0, -0.04, -0.26), mat_grip)
			_add_snap_blade(sc, "SpareBlade1", 0.085, 0.048, 0.012, mat_steel, Vector3(sign_x * -0.022, -0.02, -0.25))
			_add_snap_blade(sc, "SpareBlade2", 0.085, 0.048, 0.012, mat_steel, Vector3(sign_x * 0.022, -0.02, -0.25))
			var hilt: Node3D = _add_pivot(sc, "SheathedHilt", Vector3(0.0, -0.02, -0.32))
			_add_snap_blade(hilt, "HiltBladeNeck", 0.09, 0.058, 0.016, mat_edge, Vector3(0.0, 0.0, 0.09))
			_add_box(hilt, "HiltGuard", Vector3(0.086, 0.10, 0.028), Vector3(0.0, 0.0, 0.01), mat_steel)
			_add_cyl(hilt, "HiltBar", 0.026, 0.024, 0.22, Vector3(0.0, 0.0, -0.11), mat_grip, Vector3(90.0, 0.0, 0.0), 8)
			_add_sphere(hilt, "HiltPommel", 0.032, Vector3(0.85, 1.05, 0.72), Vector3(0.0, 0.0, -0.225), mat_steel, 6, 8)
			hilt.visible = true
			if side_i == 0:
				scabbard_l = sc
				sheathed_hilt_l = hilt
			else:
				scabbard_r = sc
				sheathed_hilt_r = hilt

		l_blade_node = _build_odm_hand_blade(l_wrist, "LeftBladePivot", -1.0, mat_grip, mat_gunmetal, mat_steel, mat_edge, mat_notch)
		r_blade_node = _build_odm_hand_blade(r_wrist, "RightBladePivot", 1.0, mat_grip, mat_gunmetal, mat_steel, mat_edge, mat_notch)
		l_blade_node.visible = false
		r_blade_node.visible = false

	# Bacaklar: Şekillendirilmiş uyluklar, yuvarlak diz kapakları, kıvrımlı binici çizmeleri (y = 0.0 exact)
	var l_hip: Node3D = _add_pivot(hips, "LeftHip", Vector3(-0.105, -0.02, 0.0))
	_add_loft(l_hip, "ThighL", [{"y": 0.02, "rx": 0.088, "rz": 0.092, "back": 1.15}, {"y": -0.18, "rx": 0.082, "rz": 0.086, "front": 1.10}, {"y": -0.39, "rx": 0.066, "rz": 0.068}], mat_pants, 12)
	_add_loft(l_hip, "StrapL", [{"y": -0.20, "rx": 0.086, "rz": 0.090}, {"y": -0.245, "rx": 0.082, "rz": 0.085}], mat_leather, 12)
	var l_knee: Node3D = _add_pivot(l_hip, "LeftKnee", Vector3(0.0, -0.40, 0.0))
	_add_sphere(l_knee, "KneeCapL", 0.066, Vector3(0.98, 0.95, 1.05), Vector3(0.0, -0.01, -0.012), mat_leather, 8, 10)
	_add_loft(l_knee, "BootL", [{"y": 0.01, "rx": 0.072, "rz": 0.074}, {"y": -0.11, "rx": 0.070, "rz": 0.076, "back": 1.16}, {"y": -0.26, "rx": 0.056, "rz": 0.060}, {"y": -0.35, "rx": 0.058, "rz": 0.064}], mat_boot, 12)
	var l_ankle: Node3D = _add_pivot(l_knee, "LeftAnkle", Vector3(0.0, -0.34, 0.0))
	_add_loft(l_ankle, "HeelL", [{"y": 0.0, "rx": 0.058, "rz": 0.064}, {"y": -0.05, "rx": 0.060, "rz": 0.068}, {"y": -0.08, "rx": 0.058, "rz": 0.066}], mat_boot, 10, Vector3(0.0, 0.0, 0.005))
	var l_toe: Node3D = _add_pivot(l_ankle, "LeftToe", Vector3(0.0, -0.04, -0.055))
	_add_loft(l_toe, "ToeBoxL", [{"y": -0.04, "rx": 0.060, "rz": 0.082, "front": 1.08}, {"y": 0.0, "rx": 0.058, "rz": 0.078}, {"y": 0.025, "rx": 0.044, "rz": 0.060}], mat_boot, 10, Vector3(0.0, 0.0, -0.055))

	var r_hip: Node3D = _add_pivot(hips, "RightHip", Vector3(0.105, -0.02, 0.0))
	_add_loft(r_hip, "ThighR", [{"y": 0.02, "rx": 0.088, "rz": 0.092, "back": 1.15}, {"y": -0.18, "rx": 0.082, "rz": 0.086, "front": 1.10}, {"y": -0.39, "rx": 0.066, "rz": 0.068}], mat_pants, 12)
	_add_loft(r_hip, "StrapR", [{"y": -0.20, "rx": 0.086, "rz": 0.090}, {"y": -0.245, "rx": 0.082, "rz": 0.085}], mat_leather, 12)
	var r_knee: Node3D = _add_pivot(r_hip, "RightKnee", Vector3(0.0, -0.40, 0.0))
	_add_sphere(r_knee, "KneeCapR", 0.066, Vector3(0.98, 0.95, 1.05), Vector3(0.0, -0.01, -0.012), mat_leather, 8, 10)
	_add_loft(r_knee, "BootR", [{"y": 0.01, "rx": 0.072, "rz": 0.074}, {"y": -0.11, "rx": 0.070, "rz": 0.076, "back": 1.16}, {"y": -0.26, "rx": 0.056, "rz": 0.060}, {"y": -0.35, "rx": 0.058, "rz": 0.064}], mat_boot, 12)
	var r_ankle: Node3D = _add_pivot(r_knee, "RightAnkle", Vector3(0.0, -0.34, 0.0))
	_add_loft(r_ankle, "HeelR", [{"y": 0.0, "rx": 0.058, "rz": 0.064}, {"y": -0.05, "rx": 0.060, "rz": 0.068}, {"y": -0.08, "rx": 0.058, "rz": 0.066}], mat_boot, 10, Vector3(0.0, 0.0, 0.005))
	var r_toe: Node3D = _add_pivot(r_ankle, "RightToe", Vector3(0.0, -0.04, -0.055))
	_add_loft(r_toe, "ToeBoxR", [{"y": -0.04, "rx": 0.060, "rz": 0.082, "front": 1.08}, {"y": 0.0, "rx": 0.058, "rz": 0.078}, {"y": 0.025, "rx": 0.044, "rz": 0.060}], mat_boot, 10, Vector3(0.0, 0.0, -0.055))

	root.set_meta("rig_joints", {
		"hips": hips,
		"waist": waist,
		"torso": torso,
		"chest": chest,
		"neck": neck,
		"head": head,
		"hair_back": hair_back,
		"skirt_l": skirt_l,
		"skirt_r": skirt_r,
		"cape_upper": cape_upper,
		"cape_mid": cape_mid,
		"cape_lower": cape_lower,
		"l_clavicle": l_clavicle,
		"l_shoulder": l_shoulder,
		"l_elbow": l_elbow,
		"l_wrist": l_wrist,
		"r_clavicle": r_clavicle,
		"r_shoulder": r_shoulder,
		"r_elbow": r_elbow,
		"r_wrist": r_wrist,
		"scabbard_l": scabbard_l,
		"scabbard_r": scabbard_r,
		"l_blade": l_blade_node,
		"r_blade": r_blade_node,
		"sheathed_hilt_l": sheathed_hilt_l,
		"sheathed_hilt_r": sheathed_hilt_r,
		"l_hip": l_hip,
		"l_knee": l_knee,
		"l_ankle": l_ankle,
		"l_toe": l_toe,
		"r_hip": r_hip,
		"r_knee": r_knee,
		"r_ankle": r_ankle,
		"r_toe": r_toe,
	})
	root.set_meta("spine_twist_joints", ["waist", "torso", "chest"])
	root.set_meta("follow_through_joints", ["cape_upper", "cape_mid", "cape_lower", "hair_back"])
	var overdrive_anchor := _add_pivot(torso, "OverdriveRingAnchor", Vector3(0.0, 0.16, 0.0))
	root.set_meta("overdrive_ring_anchor", overdrive_anchor)
	return root


static func build_titan_rig(variant_idx: int, height_meters: float) -> Node3D:
	var idx: int = clampi(variant_idx, 0, 2)
	var root := Node3D.new()
	root.name = "TitanProceduralRig"

	var skin_mat: StandardMaterial3D = TITAN_MATERIALS.build_titan_material(idx, true)
	var mat_hair: StandardMaterial3D = _make_mat(
		Color(0.15, 0.10, 0.07) if idx == 0 else (Color(0.23, 0.14, 0.09) if idx == 1 else Color(0.13, 0.08, 0.06)),
		0.90
	)
	var mat_socket: StandardMaterial3D = _make_mat(Color(0.05, 0.025, 0.025), 0.96, 0.0, 0.0)
	var mat_eye_white: StandardMaterial3D = _make_mat(Color(0.97, 0.93, 0.89), 0.20, 0.0, 0.12)
	var mat_pupil: StandardMaterial3D = _make_mat(
		Color(0.88, 0.29, 0.05) if idx == 0 else (Color(0.06, 0.03, 0.03) if idx == 1 else Color(0.94, 0.09, 0.07)),
		0.14, 0.0, 0.0
	)
	var mat_mouth_dark: StandardMaterial3D = _make_mat(Color(0.10, 0.012, 0.016), 0.96, 0.0, 0.0)
	var mat_gums: StandardMaterial3D = _make_mat(Color(0.47, 0.07, 0.09), 0.62, 0.0, 0.10)
	var mat_tongue: StandardMaterial3D = _make_mat(Color(0.65, 0.11, 0.15), 0.42, 0.0, 0.16)
	var mat_teeth: StandardMaterial3D = _make_mat(Color(0.95, 0.92, 0.82), 0.28, 0.0, 0.12)

	var w_scale: float = 1.24 if idx == 0 else (1.06 if idx == 2 else 0.96)
	var belly_d: float = 1.12 if idx == 0 else (1.28 if idx == 1 else 0.86)
	var arm_len_mult: float = 1.08 if idx == 0 else (1.26 if idx == 1 else 1.20)
	var arm_thick: float = 1.32 if idx == 0 else (0.90 if idx == 1 else 1.06)
	var leg_thick: float = 1.30 if idx == 0 else (0.92 if idx == 1 else 1.08)
	var head_mult: float = 1.18 if idx == 0 else (1.22 if idx == 1 else 1.34)
	var s: float = maxf(2.5, height_meters) / 15.0

	var hips_y: float = 6.9 * s
	var hips: Node3D = _add_pivot(root, "Hips", Vector3(0.0, hips_y, 0.0))
	_add_loft(hips, "Pelvis", [
		{"y": -0.75 * s, "rx": 1.54 * w_scale * s, "rz": 1.00 * belly_d * s, "back": 1.20},
		{"y": 0.25 * s, "rx": 1.68 * w_scale * s, "rz": 1.14 * belly_d * s, "back": 1.24},
		{"y": 1.10 * s, "rx": 1.58 * w_scale * s, "rz": 1.12 * belly_d * s, "front": 1.12},
	], skin_mat, 14)

	var waist: Node3D = _add_pivot(hips, "Waist", Vector3(0.0, 0.72 * s, 0.0))
	_add_loft(waist, "LowerBelly", [
		{"y": -0.35 * s, "rx": 1.56 * w_scale * s, "rz": 1.10 * belly_d * s, "front": 1.14},
		{"y": 0.58 * s, "rx": 1.66 * w_scale * s, "rz": 1.24 * belly_d * s, "front": 1.40 if idx == 1 else 1.18},
		{"y": 1.42 * s, "rx": 1.64 * w_scale * s, "rz": 1.16 * belly_d * s, "front": 1.26 if idx == 1 else 1.12},
	], skin_mat, 14)

	var torso: Node3D = _add_pivot(waist, "Torso", Vector3(0.0, 1.05 * s, 0.0))
	_add_loft(torso, "UpperBelly", [
		{"y": -0.35 * s, "rx": 1.60 * w_scale * s, "rz": 1.12 * belly_d * s, "front": 1.14},
		{"y": 0.65 * s, "rx": 1.78 * w_scale * s, "rz": 1.18 * belly_d * s, "front": 1.14},
		{"y": 1.62 * s, "rx": 1.98 * w_scale * s, "rz": 1.20 * s, "front": 1.10},
	], skin_mat, 14)
	_add_sphere(torso, "RibL", 0.60 * s, Vector3(1.38 * w_scale, 0.56, 0.36), Vector3(-0.88 * w_scale * s, 0.96 * s, -0.80 * s), skin_mat, 8, 10)
	_add_sphere(torso, "RibR", 0.60 * s, Vector3(1.38 * w_scale, 0.56, 0.36), Vector3(0.88 * w_scale * s, 0.96 * s, -0.80 * s), skin_mat, 8, 10)

	var chest: Node3D = _add_pivot(torso, "Chest", Vector3(0.0, 1.28 * s, 0.0))
	_add_loft(chest, "ChestSculpt", [
		{"y": -0.35 * s, "rx": 1.94 * w_scale * s, "rz": 1.18 * s},
		{"y": 1.05 * s, "rx": 2.34 * w_scale * s, "rz": 1.30 * s, "front": 1.16, "back": 1.10},
		{"y": 2.15 * s, "rx": 2.52 * w_scale * s, "rz": 1.24 * s, "front": 1.10, "back": 1.16},
		{"y": 2.85 * s, "rx": 1.75 * w_scale * s, "rz": 0.98 * s},
	], skin_mat, 24, Vector3.ZERO, Vector3.ZERO, true, true, "chest_muscle")
	_add_sphere(chest, "PecL", 1.18 * s, Vector3(1.12 * w_scale, 0.66, 0.50), Vector3(-1.00 * w_scale * s, 1.74 * s, -0.96 * s), skin_mat, 8, 12)
	_add_sphere(chest, "PecR", 1.18 * s, Vector3(1.12 * w_scale, 0.66, 0.50), Vector3(1.00 * w_scale * s, 1.74 * s, -0.96 * s), skin_mat, 8, 12)
	_add_sphere(chest, "TrapL", 1.05 * s, Vector3(1.1 * w_scale, 0.78, 0.85), Vector3(-1.15 * w_scale * s, 2.55 * s, 0.16 * s), skin_mat, 8, 10)
	_add_sphere(chest, "TrapR", 1.05 * s, Vector3(1.1 * w_scale, 0.78, 0.85), Vector3(1.15 * w_scale * s, 2.55 * s, 0.16 * s), skin_mat, 8, 10)
	_add_loft(chest, "SpineRidge", [{"y": 0.1 * s, "rx": 0.28 * s, "rz": 0.22 * s}, {"y": 1.4 * s, "rx": 0.34 * s, "rz": 0.28 * s}, {"y": 2.6 * s, "rx": 0.28 * s, "rz": 0.24 * s}], skin_mat, 8, Vector3(0.0, 0.0, 1.18 * s))

	var neck: Node3D = _add_pivot(chest, "Neck", Vector3(0.0, 2.65 * s, -0.20 * s))
	_add_loft(neck, "NeckSculpt", [{"y": -0.1 * s, "rx": 0.96 * s, "rz": 0.90 * s}, {"y": 0.45 * s, "rx": 0.78 * s, "rz": 0.74 * s}, {"y": 1.0 * s, "rx": 0.72 * s, "rz": 0.72 * s}], skin_mat, 12)
	_add_cyl(neck, "TendonL", 0.13 * s, 0.16 * s, 0.96 * s, Vector3(-0.40 * s, 0.44 * s, -0.58 * s), skin_mat, Vector3(14.0, 0.0, -16.0), 8)
	_add_cyl(neck, "TendonR", 0.13 * s, 0.16 * s, 0.96 * s, Vector3(0.40 * s, 0.44 * s, -0.58 * s), skin_mat, Vector3(14.0, 0.0, 16.0), 8)

	# KORKUNÇ ORGANİK DEV KAFA + KÜRESEL GÖZLER + KOCAMAN ÇENE + 9+9 KONİK DİŞ
	var head: Node3D = _add_pivot(neck, "Head", Vector3(0.0, 0.85 * s, -0.16 * s))
	var hs: float = s * head_mult
	_add_loft(head, "Cranium", [
		{"y": 0.65 * hs, "rx": 1.12 * hs, "rz": 1.08 * hs, "front": 0.82},
		{"y": 1.32 * hs, "rx": 1.22 * hs, "rz": 1.18 * hs, "front": 1.06},
		{"y": 1.92 * hs, "rx": 1.16 * hs, "rz": 1.16 * hs},
		{"y": 2.34 * hs, "rx": 0.72 * hs, "rz": 0.78 * hs},
		{"y": 2.48 * hs, "rx": 0.25 * hs, "rz": 0.28 * hs},
	], skin_mat, 14)
	_add_loft(head, "BackSkull", [{"y": 0.10 * hs, "rx": 1.02 * hs, "rz": 0.64 * hs}, {"y": 0.95 * hs, "rx": 1.12 * hs, "rz": 0.72 * hs}], skin_mat, 12, Vector3(0.0, 0.0, 0.52 * hs))
	_add_sphere(head, "CheekL", 0.42 * hs, Vector3(0.75, 1.35, 1.45), Vector3(-1.0 * hs, 0.72 * hs, -0.35 * hs), skin_mat, 8, 10)
	_add_sphere(head, "CheekR", 0.42 * hs, Vector3(0.75, 1.35, 1.45), Vector3(1.0 * hs, 0.72 * hs, -0.35 * hs), skin_mat, 8, 10)
	_add_sphere(head, "BrowRidge", 1.1 * hs, Vector3(1.18, 0.28, 0.58), Vector3(0.0, 1.62 * hs, -0.78 * hs), skin_mat, 8, 12)
	_add_curved_spike(head, "Nose", 0.18 * hs, 0.24 * hs, 0.52 * hs, 0.0, -0.22 * hs, skin_mat, Vector3(0.0, 1.45 * hs, -1.06 * hs), Vector3(18.0, 0.0, 0.0), 6, 3)

	_add_sphere(head, "SocketL", 0.36 * hs, Vector3(1.12, 0.72, 0.56), Vector3(-0.52 * hs, 1.28 * hs, -0.96 * hs), mat_socket, 8, 12)
	_add_sphere(head, "SocketR", 0.36 * hs, Vector3(1.12, 0.72, 0.56), Vector3(0.52 * hs, 1.28 * hs, -0.96 * hs), mat_socket, 8, 12)
	_add_sphere(head, "EyeWL", 0.24 * hs, Vector3(1.08, 0.74, 0.68), Vector3(-0.52 * hs, 1.28 * hs, -1.04 * hs), mat_eye_white, 10, 12)
	_add_sphere(head, "EyeWR", 0.24 * hs, Vector3(1.08, 0.74, 0.68), Vector3(0.52 * hs, 1.28 * hs, -1.04 * hs), mat_eye_white, 10, 12)
	_add_sphere(head, "PupilL", 0.088 * hs, Vector3(1.0, 1.0, 0.45), Vector3(-0.52 * hs, 1.28 * hs, -1.175 * hs), mat_pupil, 6, 8)
	_add_sphere(head, "PupilR", 0.088 * hs, Vector3(1.0, 1.0, 0.45), Vector3(0.52 * hs, 1.28 * hs, -1.175 * hs), mat_pupil, 6, 8)
	_add_curved_spike(head, "BrowL", 0.12 * hs, 0.14 * hs, 0.76 * hs, 0.10 * hs, 0.0, mat_hair, Vector3(-0.20 * hs, 1.44 * hs, -1.22 * hs), Vector3(0.0, 0.0, -114.0 if idx != 1 else -104.0), 6, 3)
	_add_curved_spike(head, "BrowR", 0.12 * hs, 0.14 * hs, 0.76 * hs, -0.10 * hs, 0.0, mat_hair, Vector3(0.20 * hs, 1.44 * hs, -1.22 * hs), Vector3(0.0, 0.0, 114.0 if idx != 1 else 104.0), 6, 3)

	_add_loft(head, "HairCap", [
		{"y": 1.48 * hs, "rx": 1.28 * hs, "rz": 1.26 * hs, "oz": 0.10 * hs, "front": 0.92, "back": 1.15},
		{"y": 2.08 * hs, "rx": 1.32 * hs, "rz": 1.28 * hs, "oz": 0.10 * hs},
		{"y": 2.48 * hs, "rx": 0.86 * hs, "rz": 0.84 * hs, "oz": 0.08 * hs},
		{"y": 2.60 * hs, "rx": 0.34 * hs, "rz": 0.34 * hs, "oz": 0.06 * hs},
	], mat_hair, 14)
	for hi in range(-3, 4):
		_add_curved_spike(head, "HairBackSpike_%d" % (hi + 3), 0.32 * hs, 0.28 * hs, (1.65 + float(3 - absi(hi)) * 0.18) * hs, float(hi) * 0.12 * hs, 0.35 * hs, mat_hair, Vector3(float(hi) * 0.36 * hs, 1.85 * hs, 0.95 * hs), Vector3.ZERO, 6, 3)
	_add_curved_spike(head, "HairBangL", 0.24 * hs, 0.18 * hs, 0.90 * hs, -0.18 * hs, -0.22 * hs, mat_hair, Vector3(-0.68 * hs, 1.98 * hs, -1.00 * hs), Vector3(10.0, 0.0, 18.0), 6, 3)
	_add_curved_spike(head, "HairBangR", 0.24 * hs, 0.18 * hs, 0.90 * hs, 0.18 * hs, -0.22 * hs, mat_hair, Vector3(0.68 * hs, 1.98 * hs, -1.00 * hs), Vector3(10.0, 0.0, -18.0), 6, 3)
	_add_curved_spike(head, "HairSideL", 0.26 * hs, 0.24 * hs, 1.35 * hs, -0.12 * hs, 0.06 * hs, mat_hair, Vector3(-1.16 * hs, 1.82 * hs, -0.18 * hs), Vector3(0.0, 0.0, 12.0), 6, 3)
	_add_curved_spike(head, "HairSideR", 0.26 * hs, 0.24 * hs, 1.35 * hs, 0.12 * hs, 0.06 * hs, mat_hair, Vector3(1.16 * hs, 1.82 * hs, -0.18 * hs), Vector3(0.0, 0.0, -12.0), 6, 3)

	_add_sphere(head, "ThroatCavity", 0.94 * hs, Vector3(1.04, 0.72, 0.78), Vector3(0.0, 0.62 * hs, -0.32 * hs), mat_mouth_dark, 8, 12)
	_add_loft(head, "UpperLipRim", [{"y": 0.86 * hs, "rx": 1.09 * hs, "rz": 0.98 * hs, "front": 1.06}, {"y": 1.06 * hs, "rx": 1.08 * hs, "rz": 0.98 * hs, "front": 1.04}], skin_mat, 14, Vector3(0.0, 0.0, -0.22 * hs))
	_add_loft(head, "UpperGumArch", [{"y": 0.72 * hs, "rx": 0.94 * hs, "rz": 0.82 * hs, "front": 1.02}, {"y": 0.92 * hs, "rx": 0.92 * hs, "rz": 0.80 * hs, "front": 1.00}], mat_gums, 12, Vector3(0.0, 0.0, -0.24 * hs))
	var tooth_count: int = 11
	for ti in range(tooth_count):
		var frac: float = (float(ti) / float(tooth_count - 1)) * 2.0 - 1.0
		var is_fang: bool = (ti == 2 or ti == tooth_count - 3)
		var th: float = (0.44 if is_fang else 0.25) * hs
		var ang: float = frac * 1.18
		_add_cone(head, "UTooth_%d" % ti, (0.11 if is_fang else 0.080) * hs, th, Vector3(sin(ang) * 0.86 * hs, 0.74 * hs - th * 0.45, (-0.24 - cos(ang) * 0.78) * hs), mat_teeth, Vector3(180.0, 0.0, 0.0), 8)

	var jaw: Node3D = _add_pivot(head, "Jaw", Vector3(0.0, 0.56 * hs, 0.05 * hs))
	_add_loft(jaw, "JawSculpt", [
		{"y": -0.62 * hs, "rx": 0.96 * hs, "rz": 1.00 * hs, "oz": -0.45 * hs, "front": 1.24},
		{"y": -0.22 * hs, "rx": 1.10 * hs, "rz": 1.04 * hs, "oz": -0.42 * hs, "front": 1.22},
		{"y": 0.0, "rx": 1.02 * hs, "rz": 0.94 * hs, "oz": -0.34 * hs, "front": 1.12},
	], skin_mat, 20)
	_add_loft(jaw, "LowerGumArch", [{"y": -0.14 * hs, "rx": 0.90 * hs, "rz": 0.78 * hs, "front": 1.02}, {"y": 0.05 * hs, "rx": 0.88 * hs, "rz": 0.76 * hs, "front": 1.00}], mat_gums, 16, Vector3(0.0, 0.0, -0.24 * hs))
	var tongue: Node3D = _add_pivot(jaw, "TonguePivot", Vector3(0.0, -0.02 * hs, -0.22 * hs))
	_add_loft(tongue, "TongueSculpt", [{"y": 0.0, "rx": 0.52 * hs, "rz": 0.14 * hs}, {"y": -0.58 * hs, "rx": 0.46 * hs, "rz": 0.12 * hs}, {"y": -1.18 * hs, "rx": 0.24 * hs, "rz": 0.08 * hs}], mat_tongue, 12, Vector3.ZERO, Vector3(82.0, 0.0, 0.0))
	for ti in range(tooth_count):
		var frac_l: float = (float(ti) / float(tooth_count - 1)) * 2.0 - 1.0
		var is_fang_l: bool = (ti == 2 or ti == tooth_count - 3)
		var th_l: float = (0.40 if is_fang_l else 0.23) * hs
		var ang_l: float = frac_l * 1.14
		_add_cone(jaw, "LTooth_%d" % ti, (0.11 if is_fang_l else 0.080) * hs, th_l, Vector3(sin(ang_l) * 0.88 * hs, 0.02 * hs + th_l * 0.45, (-0.30 - cos(ang_l) * 0.82) * hs), mat_teeth, Vector3.ZERO, 8)

	# Kollar: Omuz -> Dirsek -> Bilek -> Kıvrımlı Pençeli Parmaklar
	var shoulder_x: float = (2.75 * w_scale) * s
	var upper_arm_len: float = (3.30 * arm_len_mult) * s
	var forearm_len: float = (3.15 * arm_len_mult) * s

	var l_clavicle: Node3D = _add_pivot(chest, "LeftClavicle", Vector3(-1.15 * w_scale * s, 2.25 * s, 0.0))
	var l_shoulder: Node3D = _add_pivot(l_clavicle, "LeftShoulder", Vector3(-(shoulder_x - 1.15 * w_scale * s), -0.05 * s, 0.0))
	_add_sphere(l_shoulder, "DeltoidL", 0.88 * arm_thick * s, Vector3(1.0, 1.08, 0.96), Vector3(0.0, -0.2 * s, 0.0), skin_mat, 8, 12)
	_add_loft(l_shoulder, "UpperArmL", [{"y": -0.1 * s, "rx": 0.72 * arm_thick * s, "rz": 0.72 * arm_thick * s}, {"y": -upper_arm_len * 0.45, "rx": 0.78 * arm_thick * s, "rz": 0.82 * arm_thick * s, "front": 1.16}, {"y": -upper_arm_len * 0.92, "rx": 0.56 * arm_thick * s, "rz": 0.58 * arm_thick * s}], skin_mat, 12)
	var l_elbow: Node3D = _add_pivot(l_shoulder, "LeftElbow", Vector3(0.0, -upper_arm_len * 0.92, 0.0))
	_add_sphere(l_elbow, "ElbowJointL", 0.58 * arm_thick * s, Vector3(1.0, 0.90, 1.0), Vector3.ZERO, skin_mat, 8, 10)
	_add_loft(l_elbow, "ForearmL", [{"y": 0.0, "rx": 0.62 * arm_thick * s, "rz": 0.64 * arm_thick * s}, {"y": -forearm_len * 0.35, "rx": 0.68 * arm_thick * s, "rz": 0.70 * arm_thick * s}, {"y": -forearm_len * 0.95, "rx": 0.48 * arm_thick * s, "rz": 0.46 * arm_thick * s}], skin_mat, 12)
	var l_wrist: Node3D = _add_pivot(l_elbow, "LeftWrist", Vector3(0.0, -forearm_len * 0.95, 0.0))
	_add_hand_mesh(l_wrist, "HandL", 1.32 * arm_thick * s, 1.15 * s, 1.05 * arm_thick * s, skin_mat)
	_add_curved_spike(l_wrist, "ThumbL", 0.18 * arm_thick * s, 0.20 * arm_thick * s, 0.95 * s, 0.18 * s, -0.25 * s, skin_mat, Vector3(0.58 * arm_thick * s, -0.4 * s, -0.25 * s), Vector3(24.0, 0.0, 28.0), 7, 3)
	var l_fingers: Node3D = _add_pivot(l_wrist, "LeftFingers", Vector3(0.0, -0.95 * s, -0.16 * s))
	for fi in range(4):
		var fn: float = float(fi) - 1.5
		_add_curved_spike(l_fingers, "ClawL%d" % fi, 0.14 * arm_thick * s, 0.14 * arm_thick * s, (1.30 if (fi == 1 or fi == 2) else 1.08) * s, fn * 0.04 * s, -0.24 * s, skin_mat, Vector3(fn * 0.30 * arm_thick * s, 0.0, -0.06 * s), Vector3.ZERO, 8, 4)

	var r_clavicle: Node3D = _add_pivot(chest, "RightClavicle", Vector3(1.15 * w_scale * s, 2.25 * s, 0.0))
	var r_shoulder: Node3D = _add_pivot(r_clavicle, "RightShoulder", Vector3(shoulder_x - 1.15 * w_scale * s, -0.05 * s, 0.0))
	_add_sphere(r_shoulder, "DeltoidR", 0.88 * arm_thick * s, Vector3(1.0, 1.08, 0.96), Vector3(0.0, -0.2 * s, 0.0), skin_mat, 8, 12)
	_add_loft(r_shoulder, "UpperArmR", [{"y": -0.1 * s, "rx": 0.72 * arm_thick * s, "rz": 0.72 * arm_thick * s}, {"y": -upper_arm_len * 0.45, "rx": 0.78 * arm_thick * s, "rz": 0.82 * arm_thick * s, "front": 1.16}, {"y": -upper_arm_len * 0.92, "rx": 0.56 * arm_thick * s, "rz": 0.58 * arm_thick * s}], skin_mat, 12)
	var r_elbow: Node3D = _add_pivot(r_shoulder, "RightElbow", Vector3(0.0, -upper_arm_len * 0.92, 0.0))
	_add_sphere(r_elbow, "ElbowJointR", 0.58 * arm_thick * s, Vector3(1.0, 0.90, 1.0), Vector3.ZERO, skin_mat, 8, 10)
	_add_loft(r_elbow, "ForearmR", [{"y": 0.0, "rx": 0.62 * arm_thick * s, "rz": 0.64 * arm_thick * s}, {"y": -forearm_len * 0.35, "rx": 0.68 * arm_thick * s, "rz": 0.70 * arm_thick * s}, {"y": -forearm_len * 0.95, "rx": 0.48 * arm_thick * s, "rz": 0.46 * arm_thick * s}], skin_mat, 12)
	var r_wrist: Node3D = _add_pivot(r_elbow, "RightWrist", Vector3(0.0, -forearm_len * 0.95, 0.0))
	_add_hand_mesh(r_wrist, "HandR", 1.32 * arm_thick * s, 1.15 * s, 1.05 * arm_thick * s, skin_mat)
	_add_curved_spike(r_wrist, "ThumbR", 0.18 * arm_thick * s, 0.20 * arm_thick * s, 0.95 * s, -0.18 * s, -0.25 * s, skin_mat, Vector3(-0.58 * arm_thick * s, -0.4 * s, -0.25 * s), Vector3(24.0, 0.0, -28.0), 7, 3)
	var r_fingers: Node3D = _add_pivot(r_wrist, "RightFingers", Vector3(0.0, -0.95 * s, -0.16 * s))
	for fi in range(4):
		var fn_r: float = float(fi) - 1.5
		_add_curved_spike(r_fingers, "ClawR%d" % fi, 0.14 * arm_thick * s, 0.14 * arm_thick * s, (1.30 if (fi == 1 or fi == 2) else 1.08) * s, fn_r * 0.04 * s, -0.24 * s, skin_mat, Vector3(fn_r * 0.30 * arm_thick * s, 0.0, -0.06 * s), Vector3.ZERO, 8, 4)

	# Bacaklar: Kaslı uyluk, yuvarlak diz, baldır kası & anatomik ayaklar (y = 0.0 exact)
	var hip_x: float = (1.18 * w_scale) * s
	var l_hip: Node3D = _add_pivot(hips, "LeftHip", Vector3(-hip_x, -0.15 * s, 0.0))
	_add_sphere(l_hip, "HipJointL", 0.98 * leg_thick * s, Vector3(1.0, 0.92, 1.04), Vector3(0.0, 0.05 * s, 0.0), skin_mat, 8, 10)
	_add_loft(l_hip, "ThighL", [{"y": 0.25 * s, "rx": 0.94 * leg_thick * s, "rz": 0.98 * leg_thick * s, "back": 1.20}, {"y": -1.55 * s, "rx": 0.88 * leg_thick * s, "rz": 0.94 * leg_thick * s, "front": 1.18}, {"y": -3.4 * s, "rx": 0.66 * leg_thick * s, "rz": 0.68 * leg_thick * s}], skin_mat, 12)
	var l_knee: Node3D = _add_pivot(l_hip, "LeftKnee", Vector3(0.0, -3.45 * s, 0.0))
	_add_sphere(l_knee, "KneeJointL", 0.68 * leg_thick * s, Vector3(1.0, 0.92, 1.06), Vector3(0.0, -0.05 * s, -0.1 * s), skin_mat, 8, 10)
	_add_loft(l_knee, "ShinL", [{"y": 0.0, "rx": 0.66 * leg_thick * s, "rz": 0.68 * leg_thick * s}, {"y": -0.95 * s, "rx": 0.72 * leg_thick * s, "rz": 0.80 * leg_thick * s, "back": 1.25}, {"y": -2.2 * s, "rx": 0.54 * leg_thick * s, "rz": 0.58 * leg_thick * s}, {"y": -2.65 * s, "rx": 0.58 * leg_thick * s, "rz": 0.62 * leg_thick * s}], skin_mat, 12)
	var l_ankle: Node3D = _add_pivot(l_knee, "LeftAnkle", Vector3(0.0, -2.65 * s, 0.0))
	_add_loft(l_ankle, "HeelL", [{"y": 0.0, "rx": 0.62 * leg_thick * s, "rz": 0.66 * s}, {"y": -0.36 * s, "rx": 0.68 * leg_thick * s, "rz": 0.74 * s}, {"y": -0.65 * s, "rx": 0.66 * leg_thick * s, "rz": 0.70 * s}], skin_mat, 10, Vector3(0.0, 0.0, 0.04 * s))
	var l_toe: Node3D = _add_pivot(l_ankle, "LeftToe", Vector3(0.0, -0.34 * s, -0.58 * s))
	_add_loft(l_toe, "ToeBoxL", [{"y": -0.31 * s, "rx": 0.70 * leg_thick * s, "rz": 0.76 * s, "front": 1.08}, {"y": -0.02 * s, "rx": 0.66 * leg_thick * s, "rz": 0.70 * s}, {"y": 0.20 * s, "rx": 0.48 * leg_thick * s, "rz": 0.52 * s}], skin_mat, 10, Vector3(0.0, 0.0, -0.46 * s))

	var r_hip: Node3D = _add_pivot(hips, "RightHip", Vector3(hip_x, -0.15 * s, 0.0))
	_add_sphere(r_hip, "HipJointR", 0.98 * leg_thick * s, Vector3(1.0, 0.92, 1.04), Vector3(0.0, 0.05 * s, 0.0), skin_mat, 8, 10)
	_add_loft(r_hip, "ThighR", [{"y": 0.25 * s, "rx": 0.94 * leg_thick * s, "rz": 0.98 * leg_thick * s, "back": 1.20}, {"y": -1.55 * s, "rx": 0.88 * leg_thick * s, "rz": 0.94 * leg_thick * s, "front": 1.18}, {"y": -3.4 * s, "rx": 0.66 * leg_thick * s, "rz": 0.68 * leg_thick * s}], skin_mat, 12)
	var r_knee: Node3D = _add_pivot(r_hip, "RightKnee", Vector3(0.0, -3.45 * s, 0.0))
	_add_sphere(r_knee, "KneeJointR", 0.68 * leg_thick * s, Vector3(1.0, 0.92, 1.06), Vector3(0.0, -0.05 * s, -0.1 * s), skin_mat, 8, 10)
	_add_loft(r_knee, "ShinR", [{"y": 0.0, "rx": 0.66 * leg_thick * s, "rz": 0.68 * leg_thick * s}, {"y": -0.95 * s, "rx": 0.72 * leg_thick * s, "rz": 0.80 * leg_thick * s, "back": 1.25}, {"y": -2.2 * s, "rx": 0.54 * leg_thick * s, "rz": 0.58 * leg_thick * s}, {"y": -2.65 * s, "rx": 0.58 * leg_thick * s, "rz": 0.62 * leg_thick * s}], skin_mat, 12)
	var r_ankle: Node3D = _add_pivot(r_knee, "RightAnkle", Vector3(0.0, -2.65 * s, 0.0))
	_add_loft(r_ankle, "HeelR", [{"y": 0.0, "rx": 0.62 * leg_thick * s, "rz": 0.66 * s}, {"y": -0.36 * s, "rx": 0.68 * leg_thick * s, "rz": 0.74 * s}, {"y": -0.65 * s, "rx": 0.66 * leg_thick * s, "rz": 0.70 * s}], skin_mat, 10, Vector3(0.0, 0.0, 0.04 * s))
	var r_toe: Node3D = _add_pivot(r_ankle, "RightToe", Vector3(0.0, -0.34 * s, -0.58 * s))
	_add_loft(r_toe, "ToeBoxR", [{"y": -0.31 * s, "rx": 0.70 * leg_thick * s, "rz": 0.76 * s, "front": 1.08}, {"y": -0.02 * s, "rx": 0.66 * leg_thick * s, "rz": 0.70 * s}, {"y": 0.20 * s, "rx": 0.48 * leg_thick * s, "rz": 0.52 * s}], skin_mat, 10, Vector3(0.0, 0.0, -0.46 * s))

	root.set_meta("rig_joints", {
		"hips": hips,
		"waist": waist,
		"torso": torso,
		"chest": chest,
		"neck": neck,
		"head": head,
		"jaw": jaw,
		"tongue": tongue,
		"l_clavicle": l_clavicle,
		"l_shoulder": l_shoulder,
		"l_elbow": l_elbow,
		"l_wrist": l_wrist,
		"l_fingers": l_fingers,
		"r_clavicle": r_clavicle,
		"r_shoulder": r_shoulder,
		"r_elbow": r_elbow,
		"r_wrist": r_wrist,
		"r_fingers": r_fingers,
		"l_hip": l_hip,
		"l_knee": l_knee,
		"l_ankle": l_ankle,
		"l_toe": l_toe,
		"r_hip": r_hip,
		"r_knee": r_knee,
		"r_ankle": r_ankle,
		"r_toe": r_toe,
	})
	root.set_meta("wound_lip_shader_ready", true)
	root.set_meta("wound_ring_buffer_cap", 28)
	return root
