import type { ProjectFileEntry } from '../data/projectBundle';
import type { ZipFileInput } from './zipBuilder';

export type CustomAssetKind = 'model' | 'texture' | 'material' | 'doc';
export type ModelRole =
  | 'none'
  | 'player'
  | 'titan'
  | 'titan_heavy'
  | 'titan_pure'
  | 'titan_fast'
  | 'gear'
  | 'wall'
  | 'house'
  | 'prop';
export type TextureRole =
  | 'auto'
  | 'titan_heavy'
  | 'titan_pure'
  | 'titan_fast'
  | 'titan_generic';
export type GearSlot =
  | 'origin'
  | 'waist_back'
  | 'scabbards_pair'
  | 'both_hands'
  | 'hand_left'
  | 'hand_right';

export interface CustomAssetItem {
  id: string;
  originalName: string;
  sanitizedName: string;
  zipPath: string; // e.g. assets/models/core_OBJ.obj, assets/textures/wall.png, assets/notes/read_me.txt
  kind: CustomAssetKind;
  role: ModelRole;
  textureRole?: TextureRole;
  gearSlot: GearSlot;
  scale: number;
  sizeBytes: number;
  data: Uint8Array;
  previewUrl?: string;
}

export interface AssetPackOptions {
  useProceduralRigs: boolean;
  hidePlaceholderBody: boolean;
  hidePlaceholderGear: boolean;
}

export const DEFAULT_PACK_OPTIONS: AssetPackOptions = {
  useProceduralRigs: true,
  hidePlaceholderBody: false,
  hidePlaceholderGear: false,
};

export const MODEL_EXTENSIONS = [
  '.glb',
  '.gltf',
  '.obj',
  '.fbx',
  '.dae',
  '.blend',
  '.stl',
  '.ply',
  '.tscn',
  '.tres',
  '.res',
] as const;

export const MATERIAL_EXTENSIONS = ['.mtl', '.bin'] as const;

export const TEXTURE_EXTENSIONS = [
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.tga',
  '.bmp',
  '.svg',
  '.exr',
  '.hdr',
  '.tif',
  '.tiff',
  '.dds',
] as const;

export const DOC_EXTENSIONS = ['.txt', '.md'] as const;

export const ACCEPTED_ASSET_EXTENSIONS = [
  ...MODEL_EXTENSIONS,
  ...MATERIAL_EXTENSIONS,
  ...TEXTURE_EXTENSIONS,
  ...DOC_EXTENSIONS,
];

export const GEAR_SLOT_LABELS: Record<GearSlot, string> = {
  origin: 'Orijin (Model Konumu)',
  waist_back: 'Bel / Sırt',
  scabbards_pair: 'Çift Kın (Kalça)',
  both_hands: 'Çift El (Kılıç)',
  hand_left: 'Sol El',
  hand_right: 'Sağ El',
};

export const TEXTURE_ROLE_LABELS: Record<TextureRole, string> = {
  auto: 'Otomatik Import',
  titan_heavy: 'Ağır Hantal Dev Texture (15 m)',
  titan_pure: 'Saf Akılsız Titan Texture (15 m)',
  titan_fast: 'Küçük Hızlı Anormal Texture (5–7 m)',
  titan_generic: 'Genel Titan Texture',
};

export const PLAYER_TARGET_HEIGHT_M = 1.75;
export const TITAN_HEAVY_TARGET_HEIGHT_M = 15.0;
export const TITAN_PURE_TARGET_HEIGHT_M = 15.0;
export const TITAN_FAST_MIN_HEIGHT_M = 5.0;
export const TITAN_FAST_MAX_HEIGHT_M = 7.0;

export function getFileExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot < 0) return '';
  return filename.slice(dot).toLowerCase();
}

export function classifyUploadedAsset(filename: string): CustomAssetKind | null {
  const ext = getFileExtension(filename);
  if ((MODEL_EXTENSIONS as readonly string[]).includes(ext)) return 'model';
  if ((MATERIAL_EXTENSIONS as readonly string[]).includes(ext)) return 'material';
  if ((TEXTURE_EXTENSIONS as readonly string[]).includes(ext)) return 'texture';
  if ((DOC_EXTENSIONS as readonly string[]).includes(ext)) return 'doc';
  return null;
}

export function normalizeForMatch(filename: string): string {
  return filename
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'g')
    .replace(/ş/g, 's')
    .replace(/Ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/Ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/Ü/g, 'u')
    .replace(/ç/g, 'c')
    .replace(/Ç/g, 'c')
    .replace(/[–—]/g, '-')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function sanitizeAssetFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? 'asset';
  const ext = getFileExtension(base);
  const stem = ext ? base.slice(0, -ext.length) : base;
  const normalized = stem
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/[–—]/g, '-')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const safeStem = normalized || 'asset';
  return `${safeStem}${ext}`;
}

export function buildAssetZipPath(kind: CustomAssetKind, sanitizedName: string): string {
  if (kind === 'model' || kind === 'material') {
    return `assets/models/${sanitizedName}`;
  }
  if (kind === 'texture') {
    return `assets/textures/${sanitizedName}`;
  }
  return `assets/notes/${sanitizedName}`;
}

export function suggestModelAssignment(filename: string): {
  role: ModelRole;
  gearSlot: GearSlot;
} {
  const lower = normalizeForMatch(filename);

  // Check ODM gear keywords before character names
  if (/(sword|blade|kilic)/.test(lower)) {
    return { role: 'gear', gearSlot: 'both_hands' };
  }
  if (/(gas_tank|gastank|tank|scabbard|sheath|gaz)/.test(lower)) {
    return { role: 'gear', gearSlot: 'scabbards_pair' };
  }
  if (/(core|cord|wire|cable|harness|belt|odm|gear|hook|rope|techizat)/.test(lower)) {
    return { role: 'gear', gearSlot: 'origin' };
  }

  // Exact 3 Titan variant matching (supports Turkish filenames with or without diacritics)
  const isTitan = /(titan|dev)/.test(lower);
  if (isTitan) {
    if (/(agir|hantal|heavy|lumber|colossal)/.test(lower)) {
      return { role: 'titan_heavy', gearSlot: 'origin' };
    }
    if (/(kucuk|hizli|anormal|abnormal|fast|small|5-7|5_7)/.test(lower)) {
      return { role: 'titan_fast', gearSlot: 'origin' };
    }
    if (/(saf|akilsiz|pure|mindless|normal)/.test(lower)) {
      return { role: 'titan_pure', gearSlot: 'origin' };
    }
    return { role: 'titan', gearSlot: 'origin' };
  }

  if (/(wall|sur|barrier)/.test(lower)) {
    return { role: 'wall', gearSlot: 'origin' };
  }
  if (/(house|home|building|bina|ev|roof)/.test(lower)) {
    return { role: 'house', gearSlot: 'origin' };
  }
  if (/(tower|kule|gate|kapi|tree|agac|rock|prop|ruin)/.test(lower)) {
    return { role: 'prop', gearSlot: 'origin' };
  }
  if (/(eren|levi|mikasa|armin|player|hero|scout|karakter)/.test(lower)) {
    return { role: 'player', gearSlot: 'origin' };
  }

  return { role: 'none', gearSlot: 'origin' };
}

export function suggestTextureRole(filename: string): TextureRole {
  const lower = normalizeForMatch(filename);
  if (/(agir|hantal|heavy)/.test(lower) && /(titan|dev|skin|deri)/.test(lower)) {
    return 'titan_heavy';
  }
  if (/(kucuk|hizli|anormal|abnormal|fast|small)/.test(lower) && /(titan|dev|skin|deri)/.test(lower)) {
    return 'titan_fast';
  }
  if (/(saf|akilsiz|pure|mindless)/.test(lower) && /(titan|dev|skin|deri)/.test(lower)) {
    return 'titan_pure';
  }
  if (/(titan|dev)/.test(lower)) {
    return 'titan_generic';
  }
  return 'auto';
}

function escapeGdString(val: string): string {
  return val.replace(/\\/g, '/').replace(/"/g, '\\"');
}

function nodeStemFromFilename(filename: string): string {
  const ext = getFileExtension(filename);
  const raw = ext ? filename.slice(0, -ext.length) : filename;
  const clean = raw.replace(/[^a-zA-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  return clean || 'GearPart';
}

export function decodeBase64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function buildCustomAssetConfigGd(
  assets: CustomAssetItem[],
  options: AssetPackOptions = DEFAULT_PACK_OPTIONS
): string {
  const playerAsset = assets.find((a) => a.kind === 'model' && a.role === 'player');
  const titanHeavyAsset = assets.find((a) => a.kind === 'model' && a.role === 'titan_heavy');
  const titanPureAsset = assets.find((a) => a.kind === 'model' && a.role === 'titan_pure');
  const titanFastAsset = assets.find((a) => a.kind === 'model' && a.role === 'titan_fast');
  const titanAsset = assets.find((a) => a.kind === 'model' && a.role === 'titan');

  const texHeavy = assets.find((a) => a.kind === 'texture' && a.textureRole === 'titan_heavy');
  const texPure = assets.find((a) => a.kind === 'texture' && a.textureRole === 'titan_pure');
  const texFast = assets.find((a) => a.kind === 'texture' && a.textureRole === 'titan_fast');
  const texGeneric = assets.find((a) => a.kind === 'texture' && a.textureRole === 'titan_generic');

  const wallAsset = assets.find((a) => a.kind === 'model' && a.role === 'wall');
  const houseAsset = assets.find((a) => a.kind === 'model' && a.role === 'house');
  const propAssets = assets.filter((a) => a.kind === 'model' && a.role === 'prop');
  const gearAssets = assets.filter((a) => a.kind === 'model' && a.role === 'gear');

  const pathOf = (item?: CustomAssetItem) =>
    item ? `res://${escapeGdString(item.zipPath)}` : '';
  const scaleOf = (item?: CustomAssetItem) => (item ? item.scale.toFixed(2) : '1.0');

  const propArrayBlock =
    propAssets.length === 0
      ? 'const PROP_MODEL_PATHS: Array = []'
      : `const PROP_MODEL_PATHS: Array = [\n${propAssets
          .map((p) => `\t"res://${escapeGdString(p.zipPath)}",`)
          .join('\n')}\n]`;

  const useProcRigs = options.useProceduralRigs ? 'true' : 'false';
  const hideBody = options.hidePlaceholderBody ? 'true' : 'false';
  const hideGear = options.hidePlaceholderGear || gearAssets.length > 0 ? 'true' : 'false';

  const gearEntries = gearAssets.map((g) => {
    const safePath = escapeGdString(g.zipPath);
    const safeName = escapeGdString(nodeStemFromFilename(g.sanitizedName));
    return `\t{ "path": "res://${safePath}", "name": "${safeName}", "slot": "${g.gearSlot}", "scale": ${g.scale.toFixed(2)}, "offset": Vector3.ZERO, "rot_deg": Vector3.ZERO },`;
  });

  const gearArrayBlock =
    gearEntries.length === 0
      ? 'const GEAR_PARTS: Array = []'
      : `const GEAR_PARTS: Array = [\n${gearEntries.join('\n')}\n]`;

  return `extends Node
## Yüklenen özel 3B modellerin (.glb, .gltf, .obj, .fbx, .dae, .blend, .stl, .ply, .tscn),
## parçalı ODM teçhizatının, 3 Titan varyantının (15m / 15m / 5–7m) ve
## Shiganshina harita parçalarının yollarını tutar (Godot 4.8).
## Web arayüzünde dosya rollerini atayıp ZIP indirdiğinizde bu dosya otomatik güncellenir.

const USE_PROCEDURAL_RIG_MODELS: bool = ${useProcRigs}

const PLAYER_MODEL_PATH: String = "${pathOf(playerAsset)}"
const PLAYER_MODEL_SCALE: float = ${scaleOf(playerAsset)}
const PLAYER_TARGET_HEIGHT: float = ${PLAYER_TARGET_HEIGHT_M.toFixed(2)}
const PLAYER_MODEL_FACING_OFFSET_DEG: float = 0.0

## 3 Özel Titan varyantı ve gerçek metre boyları
const TITAN_HEAVY_MODEL_PATH: String = "${pathOf(titanHeavyAsset)}"
const TITAN_HEAVY_SCALE: float = ${scaleOf(titanHeavyAsset)}
const TITAN_HEAVY_TARGET_HEIGHT: float = ${TITAN_HEAVY_TARGET_HEIGHT_M.toFixed(1)}

const TITAN_PURE_MODEL_PATH: String = "${pathOf(titanPureAsset)}"
const TITAN_PURE_SCALE: float = ${scaleOf(titanPureAsset)}
const TITAN_PURE_TARGET_HEIGHT: float = ${TITAN_PURE_TARGET_HEIGHT_M.toFixed(1)}

const TITAN_FAST_MODEL_PATH: String = "${pathOf(titanFastAsset)}"
const TITAN_FAST_SCALE: float = ${scaleOf(titanFastAsset)}
const TITAN_FAST_MIN_HEIGHT: float = ${TITAN_FAST_MIN_HEIGHT_M.toFixed(1)}
const TITAN_FAST_MAX_HEIGHT: float = ${TITAN_FAST_MAX_HEIGHT_M.toFixed(1)}

## Blender/Mixamo/Sketchfab kaynaklı .glb Titan'lar çoğu zaman +Z yönüne bakar.
## Godot'da ön yön -Z olduğu için varsayılan 180° döndürme ile yüzleri oyuncuya bakar
## ve ense (NapeHitbox) tam olarak +Z sırt hizasına oturur.
const TITAN_MODEL_FACING_OFFSET_DEG: float = 180.0

## Genel yedek Titan modeli (varyant bazlı model yoksa kullanılır)
const TITAN_MODEL_PATH: String = "${pathOf(titanAsset)}"
const TITAN_MODEL_SCALE: float = ${scaleOf(titanAsset)}

## İsteğe bağlı özel Titan doku (texture) yolları (boşsa res://textures/titan_*.png kullanılır)
const TITAN_HEAVY_TEXTURE_PATH: String = "${pathOf(texHeavy)}"
const TITAN_PURE_TEXTURE_PATH: String = "${pathOf(texPure)}"
const TITAN_FAST_TEXTURE_PATH: String = "${pathOf(texFast)}"
const TITAN_GENERIC_TEXTURE_PATH: String = "${pathOf(texGeneric)}"

const HIDE_PLACEHOLDER_BODY: bool = ${hideBody}
const HIDE_PLACEHOLDER_GEAR: bool = ${hideGear}

## Harita modelleri (WorldStreamer / MapGenerator tarafından otomatik okunur)
const WALL_MODEL_PATH: String = "${pathOf(wallAsset)}"
const HOUSE_MODEL_PATH: String = "${pathOf(houseAsset)}"
${propArrayBlock}

## Parçalı teçhizat listesi. Her eleman:
## { "path": String, "name": String, "slot": String, "scale": float, "offset": Vector3, "rot_deg": Vector3 }
${gearArrayBlock}


static func instantiate_model(model_path: String, scale_val: float, node_name: String) -> Node3D:
\tif model_path.is_empty() or not ResourceLoader.exists(model_path):
\t\treturn null
\tvar res := load(model_path)
\tif res == null:
\t\treturn null

\tvar node: Node3D = null
\tif res is PackedScene:
\t\tvar inst := (res as PackedScene).instantiate()
\t\tif inst is Node3D:
\t\t\tnode = inst
\t\telse:
\t\t\tinst.queue_free()
\t\t\treturn null
\telif res is Mesh:
\t\tvar mesh_inst := MeshInstance3D.new()
\t\tmesh_inst.mesh = res as Mesh
\t\tnode = mesh_inst
\telse:
\t\treturn null

\tnode.name = node_name
\tnode.scale = Vector3.ONE * maxf(0.001, scale_val)
\treturn node


static func compute_local_aabb(root: Node3D) -> AABB:
\tvar has_bounds: bool = false
\tvar combined: AABB = AABB()
\tvar stack: Array = [{ "node": root, "xform": Transform3D.IDENTITY }]

\twhile not stack.is_empty():
\t\tvar item: Dictionary = stack.pop_back()
\t\tvar current: Node = item["node"]
\t\tvar xform: Transform3D = item["xform"]

\t\tif current is MeshInstance3D:
\t\t\tvar mi: MeshInstance3D = current as MeshInstance3D
\t\t\tif mi.mesh != null:
\t\t\t\tvar mesh_aabb: AABB = mi.mesh.get_aabb()
\t\t\t\tvar world_aabb: AABB = xform * mesh_aabb
\t\t\t\tif not has_bounds:
\t\t\t\t\tcombined = world_aabb
\t\t\t\t\thas_bounds = true
\t\t\t\telse:
\t\t\t\t\tcombined = combined.merge(world_aabb)

\t\tfor child in current.get_children():
\t\t\tif child is Node3D:
\t\t\t\tvar child_3d: Node3D = child as Node3D
\t\t\t\tstack.append({ "node": child_3d, "xform": xform * child_3d.transform })

\treturn combined if has_bounds else AABB()


static func fit_model_to_height(
\tnode: Node3D,
\ttarget_height_m: float,
\tuser_scale_mult: float = 1.0,
\tyaw_offset_deg: float = 0.0
) -> float:
\tif node == null or target_height_m <= 0.0:
\t\treturn 0.0
\tvar local_aabb: AABB = compute_local_aabb(node)
\tif local_aabb.size.y <= 0.0001:
\t\treturn 0.0

\tvar desired_h: float = maxf(0.1, target_height_m * maxf(0.05, user_scale_mult))
\tvar uniform_scale: float = desired_h / local_aabb.size.y
\tnode.scale = Vector3.ONE * uniform_scale
\tnode.rotation_degrees = Vector3(0.0, yaw_offset_deg, 0.0)

\t# Modelin ayak tabanını y = 0.0 zemin hizasına tam oturt ve dönüş açısına göre yatay merkezle
\tvar center_x: float = local_aabb.position.x + local_aabb.size.x * 0.5
\tvar center_z: float = local_aabb.position.z + local_aabb.size.z * 0.5
\tvar local_offset: Vector3 = Vector3(
\t\t-center_x * uniform_scale,
\t\t-local_aabb.position.y * uniform_scale,
\t\t-center_z * uniform_scale
\t)
\tvar yaw_basis: Basis = Basis.from_euler(Vector3(0.0, deg_to_rad(yaw_offset_deg), 0.0))
\tnode.position = yaw_basis * local_offset
\treturn desired_h


static func compute_gear_target_extent(player_height_m: float, part_name: String, slot: String) -> float:
\tvar h: float = maxf(1.0, player_height_m)
\tvar key: String = (part_name + "_" + slot).to_lower()
\tif "sword" in key or "blade" in key or "kilic" in key or slot == "both_hands" or slot == "hand_left" or slot == "hand_right":
\t\treturn h * 0.54 # ~0.95 m bıçak
\tif "gas" in key or "tank" in key or "scabbard" in key or "sheath" in key or slot == "scabbards_pair":
\t\treturn h * 0.42 # ~0.74 m gaz tüpü / kın
\tif "cord" in key or "cable" in key or "wire" in key or "rope" in key:
\t\treturn h * 0.44 # ~0.77 m çelik kablo / halat grubu
\tif "core" in key or "turbine" in key or "gear" in key or slot == "waist_back":
\t\treturn h * 0.34 # ~0.60 m bel çekirdek ünitesi
\treturn h * 0.42


static func fit_gear_to_player(
\tnode: Node3D,
\tplayer_height_m: float,
\tpart_name: String,
\tslot: String,
\tuser_scale_mult: float = 1.0
) -> float:
\tif node == null:
\t\treturn 0.0
\tvar local_aabb: AABB = compute_local_aabb(node)
\tvar max_dim: float = maxf(local_aabb.size.x, maxf(local_aabb.size.y, local_aabb.size.z))
\tif max_dim <= 0.0001:
\t\treturn 0.0

\tvar base_target: float = compute_gear_target_extent(player_height_m, part_name, slot)
\t# Aşırı büyük/devasa .obj ihraçlarını ve yanlış çarpanları 1.75m karaktere göre güvenle sınırla
\tvar clamped_mult: float = clampf(user_scale_mult, 0.15, 2.2)
\tvar desired_extent: float = base_target * clamped_mult
\tvar uniform_scale: float = desired_extent / max_dim
\tnode.scale = Vector3.ONE * uniform_scale

\t# Parçayı kendi geometrik merkezine oturt (ekleme düzgün yapışsın, uzağa fırlamasın)
\tvar center: Vector3 = local_aabb.position + local_aabb.size * 0.5
\tnode.position = -center * uniform_scale
\treturn desired_extent


static func get_titan_model_path(variant_idx: int) -> String:
\tmatch variant_idx:
\t\t0:
\t\t\tif not TITAN_HEAVY_MODEL_PATH.is_empty():
\t\t\t\treturn TITAN_HEAVY_MODEL_PATH
\t\t1:
\t\t\tif not TITAN_PURE_MODEL_PATH.is_empty():
\t\t\t\treturn TITAN_PURE_MODEL_PATH
\t\t2:
\t\t\tif not TITAN_FAST_MODEL_PATH.is_empty():
\t\t\t\treturn TITAN_FAST_MODEL_PATH
\treturn TITAN_MODEL_PATH


static func get_titan_scale_mult(variant_idx: int) -> float:
\tmatch variant_idx:
\t\t0:
\t\t\tif not TITAN_HEAVY_MODEL_PATH.is_empty():
\t\t\t\treturn TITAN_HEAVY_SCALE
\t\t1:
\t\t\tif not TITAN_PURE_MODEL_PATH.is_empty():
\t\t\t\treturn TITAN_PURE_SCALE
\t\t2:
\t\t\tif not TITAN_FAST_MODEL_PATH.is_empty():
\t\t\t\treturn TITAN_FAST_SCALE
\treturn TITAN_MODEL_SCALE


static func get_titan_texture_override(variant_idx: int) -> String:
\tmatch variant_idx:
\t\t0:
\t\t\tif not TITAN_HEAVY_TEXTURE_PATH.is_empty():
\t\t\t\treturn TITAN_HEAVY_TEXTURE_PATH
\t\t1:
\t\t\tif not TITAN_PURE_TEXTURE_PATH.is_empty():
\t\t\t\treturn TITAN_PURE_TEXTURE_PATH
\t\t2:
\t\t\tif not TITAN_FAST_TEXTURE_PATH.is_empty():
\t\t\t\treturn TITAN_FAST_TEXTURE_PATH
\treturn TITAN_GENERIC_TEXTURE_PATH
`;
}

export function buildAssetManifestTxt(
  assets: CustomAssetItem[],
  options: AssetPackOptions = DEFAULT_PACK_OPTIONS
): string {
  const models = assets.filter((a) => a.kind === 'model');
  const materials = assets.filter((a) => a.kind === 'material');
  const textures = assets.filter((a) => a.kind === 'texture');
  const docs = assets.filter((a) => a.kind === 'doc');

  const lines: string[] = [
    '============================================================',
    '  YÜKLENEN ÖZEL VARLIKLAR (GODOT 4.8)',
    '============================================================',
    '',
    `Toplam özel dosya: ${assets.length} (${models.length} model, ${materials.length} materyal/bin, ${textures.length} texture, ${docs.length} not)`,
    `Ana karakter hedef boyu: ${PLAYER_TARGET_HEIGHT_M.toFixed(2)} m (AABB otomatik ölçekli)`,
    `Titan hedef boyları: Ağır Hantal ${TITAN_HEAVY_TARGET_HEIGHT_M.toFixed(0)} m · Saf Akılsız ${TITAN_PURE_TARGET_HEIGHT_M.toFixed(0)} m · Küçük Hızlı Anormal ${TITAN_FAST_MIN_HEIGHT_M.toFixed(0)}–${TITAN_FAST_MAX_HEIGHT_M.toFixed(0)} m`,
    `PlaceholderRig gövde gizli mi: ${options.hidePlaceholderBody ? 'Evet' : 'Hayır'}`,
    `PlaceholderRig ekipman gizli mi: ${options.hidePlaceholderGear ? 'Evet' : 'Hayır (teçhizat atanırsa otomatik gizlenir)'}`,
    '',
    'MODELLER (res://assets/models/)',
    '------------------------------------------------------------',
  ];

  if (models.length === 0) {
    lines.push('- Henüz özel 3B model eklenmedi.');
  } else {
    for (const m of models) {
      const roleText =
        m.role === 'player'
          ? `Player Modeli (${PLAYER_TARGET_HEIGHT_M.toFixed(2)} m otomatik boy)`
          : m.role === 'titan_heavy'
          ? `Ağır Hantal Dev Titan (${TITAN_HEAVY_TARGET_HEIGHT_M.toFixed(0)} m)`
          : m.role === 'titan_pure'
          ? `Saf Akılsız Titan (${TITAN_PURE_TARGET_HEIGHT_M.toFixed(0)} m)`
          : m.role === 'titan_fast'
          ? `Küçük Hızlı Anormal Titan (${TITAN_FAST_MIN_HEIGHT_M.toFixed(0)}–${TITAN_FAST_MAX_HEIGHT_M.toFixed(0)} m)`
          : m.role === 'titan'
          ? 'Genel Titan Modeli (Yedek)'
          : m.role === 'wall'
          ? 'Dış Sur Modeli (WorldStreamer)'
          : m.role === 'house'
          ? 'Ev Modeli (WorldStreamer MultiMesh)'
          : m.role === 'prop'
          ? 'Kule / Prop Modeli (WorldStreamer)'
          : m.role === 'gear'
          ? `Teçhizat Parçası · Slot: ${GEAR_SLOT_LABELS[m.gearSlot]}`
          : 'Sadece Arşivde';
      lines.push(`- res://${m.zipPath}  |  ${roleText}  |  İnce Ölçek Çarpanı: ${m.scale.toFixed(2)}`);
    }
  }

  if (materials.length > 0) {
    lines.push(
      '',
      'MATERYAL / YARDIMCI DOSYALAR (res://assets/models/)',
      '------------------------------------------------------------'
    );
    for (const mat of materials) {
      lines.push(`- res://${mat.zipPath}  |  ${mat.sizeBytes} byte`);
    }
  }

  lines.push(
    '',
    'TEXTURE DOSYALARI (res://assets/textures/)',
    '------------------------------------------------------------'
  );

  if (textures.length === 0) {
    lines.push('- Özel texture eklenmedi (yerleşik res://textures/titan_*.png PBR dokuları kullanılacak).');
  } else {
    for (const t of textures) {
      const tr = t.textureRole ? TEXTURE_ROLE_LABELS[t.textureRole] : TEXTURE_ROLE_LABELS.auto;
      lines.push(`- res://${t.zipPath}  |  ${tr}  |  ${t.sizeBytes} byte`);
    }
  }

  if (docs.length > 0) {
    lines.push(
      '',
      'EKLENEN NOTLAR (res://assets/notes/)',
      '------------------------------------------------------------'
    );
    for (const d of docs) {
      lines.push(`- res://${d.zipPath}  |  ${d.sizeBytes} byte`);
    }
  }

  lines.push(
    '',
    'NOT: Godot 4.8 .glb/.gltf/.fbx/.dae/.blend dosyalarını PackedScene,',
    '.obj/.stl/.ply dosyalarını Mesh olarak içe aktarır. custom_asset_config.gd',
    'tüm karakter/Titan modellerini AABB üzerinden otomatik hedef boyuna ölçekler',
    've TitanMaterials.gd dokusuz yüzeylere PBR deri dokusunu uygular.'
  );

  return lines.join('\n') + '\n';
}

export function mergeBundleWithCustomAssets(
  coreFiles: ProjectFileEntry[],
  customAssets: CustomAssetItem[],
  options: AssetPackOptions = DEFAULT_PACK_OPTIONS
): ZipFileInput[] {
  const shouldRewriteConfig =
    customAssets.length > 0 ||
    !options.useProceduralRigs ||
    options.hidePlaceholderBody ||
    options.hidePlaceholderGear;

  const result: ZipFileInput[] = coreFiles.map((file) => {
    if (file.path === 'scripts/custom_asset_config.gd' && shouldRewriteConfig) {
      return {
        path: file.path,
        content: buildCustomAssetConfigGd(customAssets, options),
      };
    }
    if (file.encoding === 'base64') {
      return {
        path: file.path,
        content: decodeBase64ToBytes(file.content),
      };
    }
    return {
      path: file.path,
      content: file.content,
    };
  });

  if (customAssets.length > 0) {
    result.push({
      path: 'assets/ASSET_MANIFEST.txt',
      content: buildAssetManifestTxt(customAssets, options),
    });

    for (const asset of customAssets) {
      result.push({
        path: asset.zipPath,
        content: asset.data,
      });
    }
  }

  return result;
}

export function isImagePreviewable(filename: string): boolean {
  const ext = getFileExtension(filename);
  return ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.svg'].includes(ext);
}
