import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  buildAssetZipPath,
  buildCustomAssetConfigGd,
  classifyUploadedAsset,
  mergeBundleWithCustomAssets,
  sanitizeAssetFilename,
  suggestModelAssignment,
  suggestTextureRole,
  type CustomAssetItem,
} from './customAssets';
import { buildZipArchive } from './zipBuilder';
import { PROJECT_BUNDLE } from '../data/projectBundle';

test('classifyUploadedAsset supports GLB, OBJ, FBX, MTL, textures, and companion docs', () => {
  assert.equal(classifyUploadedAsset('erenyeager.glb'), 'model');
  assert.equal(classifyUploadedAsset('core_OBJ.obj'), 'model');
  assert.equal(classifyUploadedAsset('TitanRig.FBX'), 'model');
  assert.equal(classifyUploadedAsset('gear.dae'), 'model');
  assert.equal(classifyUploadedAsset('scene.blend'), 'model');
  assert.equal(classifyUploadedAsset('blade.stl'), 'model');
  assert.equal(classifyUploadedAsset('core_OBJ.mtl'), 'material');
  assert.equal(classifyUploadedAsset('buffer.bin'), 'material');
  assert.equal(classifyUploadedAsset('jacket_albedo.png'), 'texture');
  assert.equal(classifyUploadedAsset('normal.dds'), 'texture');
  assert.equal(classifyUploadedAsset('read me.txt'), 'doc');
  assert.equal(classifyUploadedAsset('script.exe'), null);
});

test('sanitizeAssetFilename handles Turkish characters and en-dash safely', () => {
  assert.equal(
    sanitizeAssetFilename('Ağır Hantal Dev Titan (15m).glb'),
    'Agir_Hantal_Dev_Titan_15m.glb'
  );
  assert.equal(
    sanitizeAssetFilename('Küçük Hızlı Anormal Titan (5–7m).glb'),
    'Kucuk_Hizli_Anormal_Titan_5-7m.glb'
  );
  assert.equal(sanitizeAssetFilename('read me.txt'), 'read_me.txt');
  assert.equal(sanitizeAssetFilename('../../evil\\wall.PNG'), 'wall.png');
  assert.equal(buildAssetZipPath('model', 'core_OBJ.obj'), 'assets/models/core_OBJ.obj');
  assert.equal(buildAssetZipPath('material', 'core_OBJ.mtl'), 'assets/models/core_OBJ.mtl');
  assert.equal(buildAssetZipPath('texture', 'wall.png'), 'assets/textures/wall.png');
  assert.equal(buildAssetZipPath('doc', 'read_me.txt'), 'assets/notes/read_me.txt');
});

test('suggestModelAssignment auto-detects the 3 exact Turkish Titan filenames, Eren, gear, and map assets', () => {
  assert.deepEqual(suggestModelAssignment('Ağır Hantal Dev Titan (15m).glb'), {
    role: 'titan_heavy',
    gearSlot: 'origin',
  });
  assert.deepEqual(suggestModelAssignment('Saf Akılsız Titan (15m).glb'), {
    role: 'titan_pure',
    gearSlot: 'origin',
  });
  assert.deepEqual(suggestModelAssignment('Küçük Hızlı Anormal Titan (5–7m).glb'), {
    role: 'titan_fast',
    gearSlot: 'origin',
  });
  assert.deepEqual(suggestModelAssignment('beast_titan.glb'), {
    role: 'titan',
    gearSlot: 'origin',
  });
  assert.deepEqual(suggestModelAssignment('erenyeager_modified.fbx'), {
    role: 'player',
    gearSlot: 'origin',
  });
  assert.deepEqual(suggestModelAssignment('sword_OBJ.obj'), {
    role: 'gear',
    gearSlot: 'both_hands',
  });
  assert.deepEqual(suggestModelAssignment('gas_tank_OBJ.obj'), {
    role: 'gear',
    gearSlot: 'scabbards_pair',
  });
  assert.deepEqual(suggestModelAssignment('outer_wall_segment.glb'), {
    role: 'wall',
    gearSlot: 'origin',
  });
  assert.deepEqual(suggestModelAssignment('shiganshina_house.obj'), {
    role: 'house',
    gearSlot: 'origin',
  });
  assert.deepEqual(suggestModelAssignment('watch_tower.glb'), {
    role: 'prop',
    gearSlot: 'origin',
  });
});

test('suggestTextureRole auto-detects Titan skin textures', () => {
  assert.equal(suggestTextureRole('agir_hantal_titan_skin.png'), 'titan_heavy');
  assert.equal(suggestTextureRole('saf_akilsiz_dev.jpg'), 'titan_pure');
  assert.equal(suggestTextureRole('kucuk_hizli_anormal_deri.webp'), 'titan_fast');
  assert.equal(suggestTextureRole('titan_albedo.png'), 'titan_generic');
  assert.equal(suggestTextureRole('wall_stone.png'), 'auto');
});

test('buildCustomAssetConfigGd writes 1.75m player height, 3 Titan variant paths/heights, textures, and AABB fitter', () => {
  const assets: CustomAssetItem[] = [
    {
      id: '1',
      originalName: 'eren.glb',
      sanitizedName: 'eren.glb',
      zipPath: 'assets/models/eren.glb',
      kind: 'model',
      role: 'player',
      gearSlot: 'origin',
      scale: 1.0,
      sizeBytes: 4,
      data: new Uint8Array([103, 108, 84, 70]),
    },
    {
      id: '2',
      originalName: 'Ağır Hantal Dev Titan (15m).glb',
      sanitizedName: 'Agir_Hantal_Dev_Titan_15m.glb',
      zipPath: 'assets/models/Agir_Hantal_Dev_Titan_15m.glb',
      kind: 'model',
      role: 'titan_heavy',
      gearSlot: 'origin',
      scale: 1.0,
      sizeBytes: 4,
      data: new Uint8Array([103, 108, 84, 70]),
    },
    {
      id: '3',
      originalName: 'Saf Akılsız Titan (15m).glb',
      sanitizedName: 'Saf_Akilsiz_Titan_15m.glb',
      zipPath: 'assets/models/Saf_Akilsiz_Titan_15m.glb',
      kind: 'model',
      role: 'titan_pure',
      gearSlot: 'origin',
      scale: 1.0,
      sizeBytes: 4,
      data: new Uint8Array([103, 108, 84, 70]),
    },
    {
      id: '4',
      originalName: 'Küçük Hızlı Anormal Titan (5–7m).glb',
      sanitizedName: 'Kucuk_Hizli_Anormal_Titan_5-7m.glb',
      zipPath: 'assets/models/Kucuk_Hizli_Anormal_Titan_5-7m.glb',
      kind: 'model',
      role: 'titan_fast',
      gearSlot: 'origin',
      scale: 1.0,
      sizeBytes: 4,
      data: new Uint8Array([103, 108, 84, 70]),
    },
    {
      id: '5',
      originalName: 'titan_heavy_skin.png',
      sanitizedName: 'titan_heavy_skin.png',
      zipPath: 'assets/textures/titan_heavy_skin.png',
      kind: 'texture',
      role: 'none',
      textureRole: 'titan_heavy',
      gearSlot: 'origin',
      scale: 1.0,
      sizeBytes: 8,
      data: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    },
    {
      id: '6',
      originalName: 'wall_maria.glb',
      sanitizedName: 'wall_maria.glb',
      zipPath: 'assets/models/wall_maria.glb',
      kind: 'model',
      role: 'wall',
      gearSlot: 'origin',
      scale: 1.0,
      sizeBytes: 4,
      data: new Uint8Array([103, 108, 84, 70]),
    },
  ];
  const gd = buildCustomAssetConfigGd(assets, {
    useProceduralRigs: false,
    hidePlaceholderBody: true,
    hidePlaceholderGear: false,
  });
  assert.match(gd, /const USE_PROCEDURAL_RIG_MODELS: bool = false/);
  assert.match(gd, /const PLAYER_MODEL_PATH: String = "res:\/\/assets\/models\/eren\.glb"/);
  assert.match(gd, /const PLAYER_TARGET_HEIGHT: float = 1\.75/);
  assert.match(gd, /const TITAN_HEAVY_MODEL_PATH: String = "res:\/\/assets\/models\/Agir_Hantal_Dev_Titan_15m\.glb"/);
  assert.match(gd, /const TITAN_PURE_MODEL_PATH: String = "res:\/\/assets\/models\/Saf_Akilsiz_Titan_15m\.glb"/);
  assert.match(gd, /const TITAN_FAST_MODEL_PATH: String = "res:\/\/assets\/models\/Kucuk_Hizli_Anormal_Titan_5-7m\.glb"/);
  assert.match(gd, /const TITAN_HEAVY_TARGET_HEIGHT: float = 15\.0/);
  assert.match(gd, /const TITAN_PURE_TARGET_HEIGHT: float = 15\.0/);
  assert.match(gd, /const TITAN_FAST_MIN_HEIGHT: float = 5\.0/);
  assert.match(gd, /const TITAN_FAST_MAX_HEIGHT: float = 7\.0/);
  assert.match(gd, /const TITAN_HEAVY_TEXTURE_PATH: String = "res:\/\/assets\/textures\/titan_heavy_skin\.png"/);
  assert.match(gd, /const WALL_MODEL_PATH: String = "res:\/\/assets\/models\/wall_maria\.glb"/);
  assert.match(gd, /static func fit_model_to_height/);
  assert.match(gd, /static func compute_local_aabb/);
  assert.match(gd, /static func fit_gear_to_player/);
  assert.match(gd, /const TITAN_MODEL_FACING_OFFSET_DEG: float = 180\.0/);
  assert.match(gd, /const PLAYER_MODEL_FACING_OFFSET_DEG: float = 0\.0/);
});

test('mergeBundleWithCustomAssets packs bundled PNG PBR textures and custom Titan GLBs into a valid ZIP', () => {
  const glbBytes = new TextEncoder().encode('glTF');
  const custom: CustomAssetItem[] = [
    {
      id: 't1',
      originalName: 'Ağır Hantal Dev Titan (15m).glb',
      sanitizedName: 'Agir_Hantal_Dev_Titan_15m.glb',
      zipPath: 'assets/models/Agir_Hantal_Dev_Titan_15m.glb',
      kind: 'model',
      role: 'titan_heavy',
      gearSlot: 'origin',
      scale: 1,
      sizeBytes: glbBytes.length,
      data: glbBytes,
    },
  ];

  const merged = mergeBundleWithCustomAssets(PROJECT_BUNDLE.files, custom, {
    useProceduralRigs: true,
    hidePlaceholderBody: false,
    hidePlaceholderGear: false,
  });
  const archive = buildZipArchive(merged);
  const tmpPath = '/tmp/verify_assets_zip.zip';
  writeFileSync(tmpPath, archive);
  try {
    const pyCheck = execFileSync(
      'python3',
      [
        '-c',
        `import zipfile, sys
with zipfile.ZipFile(sys.argv[1], 'r') as z:
    assert z.testzip() is None
    names = z.namelist()
    assert 'assets/models/Agir_Hantal_Dev_Titan_15m.glb' in names
    assert 'scripts/titan_materials.gd' in names
    assert 'scripts/procedural_rig_builder.gd' in names
    assert 'textures/titan_heavy_albedo.png' in names
    assert 'textures/titan_pure_albedo.png' in names
    assert 'textures/titan_fast_albedo.png' in names
    assert 'textures/titan_skin_normal.png' in names
    assert 'textures/titan_skin_roughness.png' in names
    assert 'textures/scout_jacket_albedo.png' in names
    for t in ['textures/titan_heavy_albedo.png', 'textures/titan_skin_normal.png']:
        assert z.read(t)[:8] == b'\\x89PNG\\r\\n\\x1a\\n', f'Invalid PNG header: {t}'
    cfg = z.read('scripts/custom_asset_config.gd').decode('utf-8')
    assert 'USE_PROCEDURAL_RIG_MODELS: bool = true' in cfg
    assert 'PLAYER_TARGET_HEIGHT: float = 1.75' in cfg
    assert 'Agir_Hantal_Dev_Titan_15m.glb' in cfg
    print('TITAN_BUNDLE_ZIP_OK', len(names))`,
        tmpPath,
      ],
      { encoding: 'utf8' }
    );
    assert.match(pyCheck, /TITAN_BUNDLE_ZIP_OK/);
  } finally {
    unlinkSync(tmpPath);
  }
});
