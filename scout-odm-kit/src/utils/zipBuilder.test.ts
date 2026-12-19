import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { buildZipArchive, crc32 } from './zipBuilder';
import { PROJECT_BUNDLE } from '../data/projectBundle';

test('crc32 matches standard IEEE check value for "123456789"', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('buildZipArchive produces valid ZIP verified by unzip and python zipfile', () => {
  const archive = buildZipArchive(
    PROJECT_BUNDLE.files.map((f) => ({ path: f.path, content: f.content }))
  );

  // Verify PK magic header and EOCD signature
  assert.equal(archive[0], 0x50);
  assert.equal(archive[1], 0x4b);
  assert.equal(archive[2], 0x03);
  assert.equal(archive[3], 0x04);

  const eocdOffset = archive.length - 22;
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 10, true), PROJECT_BUNDLE.fileCount);

  const tmpPath = '/tmp/verify_client_zip.zip';
  writeFileSync(tmpPath, archive);
  try {
    const unzipOut = execFileSync('unzip', ['-t', tmpPath], { encoding: 'utf8' });
    assert.match(unzipOut, /No errors detected in compressed data/);

    const pyCheck = execFileSync(
      'python3',
      [
        '-c',
        `import zipfile, sys
with zipfile.ZipFile(sys.argv[1], 'r') as z:
    assert z.testzip() is None
    names = z.namelist()
    assert len(names) == ${PROJECT_BUNDLE.fileCount}, len(names)
    assert 'project.godot' in names
    assert 'scenes/main.tscn' in names
    assert 'scripts/player_controller.gd' in names
    assert 'scripts/custom_asset_config.gd' in names
    print('PY_OK', len(names))`,
        tmpPath,
      ],
      { encoding: 'utf8' }
    );
    assert.equal(pyCheck.trim(), `PY_OK ${PROJECT_BUNDLE.fileCount}`);
  } finally {
    unlinkSync(tmpPath);
  }
});
