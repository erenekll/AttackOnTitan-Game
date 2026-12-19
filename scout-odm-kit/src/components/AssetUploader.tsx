import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  Box,
  Download,
  FileText,
  Image as ImageIcon,
  Layers,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ACCEPTED_ASSET_EXTENSIONS,
  GEAR_SLOT_LABELS,
  MODEL_EXTENSIONS,
  MATERIAL_EXTENSIONS,
  TEXTURE_EXTENSIONS,
  TEXTURE_ROLE_LABELS,
  DOC_EXTENSIONS,
  buildAssetZipPath,
  classifyUploadedAsset,
  isImagePreviewable,
  sanitizeAssetFilename,
  suggestModelAssignment,
  suggestTextureRole,
  type AssetPackOptions,
  type CustomAssetItem,
  type CustomAssetKind,
  type GearSlot,
  type ModelRole,
  type TextureRole,
} from '../utils/customAssets';
import { formatBytes } from '../utils/odmPhysics';

interface AssetUploaderProps {
  assets: CustomAssetItem[];
  packOptions: AssetPackOptions;
  coreFileCount: number;
  onAddAssets: (items: CustomAssetItem[]) => void;
  onUpdateRole: (id: string, role: ModelRole) => void;
  onUpdateTextureRole: (id: string, textureRole: TextureRole) => void;
  onUpdateGearSlot: (id: string, slot: GearSlot) => void;
  onUpdateScale: (id: string, scale: number) => void;
  onUpdatePackOptions: (next: AssetPackOptions) => void;
  onRemoveAsset: (id: string) => void;
  onClearAll: () => void;
  onDownloadZip: () => void;
}

function makeUniqueFilename(
  candidate: string,
  kind: CustomAssetKind,
  usedPaths: Set<string>
): string {
  const initialPath = buildAssetZipPath(kind, candidate);
  if (!usedPaths.has(initialPath)) {
    usedPaths.add(initialPath);
    return candidate;
  }

  const dot = candidate.lastIndexOf('.');
  const stem = dot >= 0 ? candidate.slice(0, dot) : candidate;
  const ext = dot >= 0 ? candidate.slice(dot) : '';

  let counter = 2;
  while (counter < 1000) {
    const nextName = `${stem}_${counter}${ext}`;
    const nextPath = buildAssetZipPath(kind, nextName);
    if (!usedPaths.has(nextPath)) {
      usedPaths.add(nextPath);
      return nextName;
    }
    counter += 1;
  }

  const fallback = `${stem}_${Date.now()}${ext}`;
  usedPaths.add(buildAssetZipPath(kind, fallback));
  return fallback;
}

function createAssetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `asset_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function getKindLabel(kind: CustomAssetKind): string {
  switch (kind) {
    case 'model':
      return '3B Model';
    case 'material':
      return 'Materyal / Bin';
    case 'texture':
      return 'Texture';
    case 'doc':
      return 'Not / Doküman';
  }
}

export function AssetUploader({
  assets,
  packOptions,
  coreFileCount,
  onAddAssets,
  onUpdateRole,
  onUpdateTextureRole,
  onUpdateGearSlot,
  onUpdateScale,
  onUpdatePackOptions,
  onRemoveAsset,
  onClearAll,
  onDownloadZip,
}: AssetUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);

  const totalSizeBytes = assets.reduce((sum, item) => sum + item.sizeBytes, 0);
  const modelCount = assets.filter((item) => item.kind === 'model').length;
  const gearCount = assets.filter((item) => item.kind === 'model' && item.role === 'gear').length;
  const textureCount = assets.filter((item) => item.kind === 'texture').length;
  const extraCount = assets.filter(
    (item) => item.kind === 'material' || item.kind === 'doc'
  ).length;
  const hasManifest = assets.length > 0;
  const totalZipEntries = coreFileCount + assets.length + (hasManifest ? 1 : 0);

  const processFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    setWarning(null);
    setIsReading(true);

    const unsupported: string[] = [];
    const added: CustomAssetItem[] = [];
    const usedPaths = new Set(assets.map((a) => a.zipPath));
    const singleTaken = new Set<ModelRole>(
      assets
        .filter((a) =>
          ['player', 'titan', 'titan_heavy', 'titan_pure', 'titan_fast', 'wall', 'house'].includes(
            a.role
          )
        )
        .map((a) => a.role)
    );
    const texTaken = new Set<TextureRole>(
      assets
        .filter((a) => a.kind === 'texture' && a.textureRole && a.textureRole !== 'auto')
        .map((a) => a.textureRole!)
    );

    try {
      for (const file of incoming) {
        const kind = classifyUploadedAsset(file.name);
        if (!kind) {
          unsupported.push(file.name);
          continue;
        }

        const buffer = await file.arrayBuffer();
        const data = new Uint8Array(buffer);
        const sanitizedBase = sanitizeAssetFilename(file.name);
        const uniqueName = makeUniqueFilename(sanitizedBase, kind, usedPaths);
        const zipPath = buildAssetZipPath(kind, uniqueName);
        const previewUrl = isImagePreviewable(file.name)
          ? URL.createObjectURL(file)
          : undefined;

        let role: ModelRole = 'none';
        let gearSlot: GearSlot = 'origin';
        let textureRole: TextureRole = 'auto';

        if (kind === 'model') {
          const suggestion = suggestModelAssignment(file.name);
          if (
            ['player', 'titan', 'titan_heavy', 'titan_pure', 'titan_fast', 'wall', 'house'].includes(
              suggestion.role
            )
          ) {
            if (!singleTaken.has(suggestion.role)) {
              role = suggestion.role;
              singleTaken.add(suggestion.role);
            }
          } else if (suggestion.role === 'prop') {
            role = 'prop';
          } else if (suggestion.role === 'gear') {
            role = 'gear';
            gearSlot = suggestion.gearSlot;
          }
        } else if (kind === 'texture') {
          const suggestedTex = suggestTextureRole(file.name);
          if (suggestedTex !== 'auto' && !texTaken.has(suggestedTex)) {
            textureRole = suggestedTex;
            texTaken.add(suggestedTex);
          }
        }

        added.push({
          id: createAssetId(),
          originalName: file.name,
          sanitizedName: uniqueName,
          zipPath,
          kind,
          role,
          textureRole,
          gearSlot,
          scale: 1,
          sizeBytes: data.byteLength,
          data,
          previewUrl,
        });
      }

      if (added.length > 0) {
        onAddAssets(added);
      }

      if (unsupported.length > 0) {
        setWarning(
          `Desteklenmeyen dosya atlandı: ${unsupported.join(', ')}. Desteklenen uzantılar: ${ACCEPTED_ASSET_EXTENSIONS.join(', ')}.`
        );
      }
    } finally {
      setIsReading(false);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    void processFiles(event.dataTransfer.files);
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      void processFiles(event.target.files);
    }
    event.target.value = '';
  };

  const openFilePicker = () => {
    fileInputRef.current?.click();
  };

  return (
    <section id="varliklar" className="scroll-mt-16 py-16 border-t border-[#222B35]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-wide text-[#4CC093] mb-2">
              Özel Model, 3 Titan Varyantı (15m / 5–7m) ve Texture Paketi
            </p>
            <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#F0F5F9]">
              Titanlar, karakter (1.75 m), teçhizat ve harita modellerini ekle
            </h2>
            <p className="mt-3 text-sm md:text-base text-[#96A7B8] leading-relaxed">
              Yüklediğiniz <span className="font-mono text-[0.9em] text-[#D5E0EB]">.glb/.fbx/.obj</span>{' '}
              ana karakter otomatik <strong className="text-[#E8EEF3] font-medium">1.75 m</strong>,
              Ağır Hantal ve Saf Akılsız devler <strong className="text-[#E8EEF3] font-medium">15 m</strong>,
              Küçük Hızlı Anormal dev ise <strong className="text-[#E8EEF3] font-medium">5–7 m</strong>{' '}
              boyuna ölçeklenir. Dokusuz yüzeylere paketteki PBR deri ve ceket dokuları otomatik uygulanır.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {assets.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="px-3.5 py-2 text-xs font-medium text-[#A9B9C8] hover:text-[#F0F5F9] border border-[#2A3540] hover:border-[#3D4C5C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Tümünü Temizle
              </button>
            )}
            <button
              type="button"
              onClick={onDownloadZip}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B120F] bg-[#3CA87F] hover:bg-[#4CC093] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {assets.length > 0
                  ? `Özel Varlıklarla ZIP İndir (${totalZipEntries} dosya)`
                  : `ZIP İndir (${coreFileCount} temel dosya)`}
              </span>
            </button>
          </div>
        </div>

        {/* Drag-and-drop zone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed transition-colors p-8 md:p-10 text-center ${
            isDragging
              ? 'border-[#4CC093] bg-[#162721]'
              : 'border-[#2E3A46] bg-[#141A20] hover:border-[#3F5162]'
          }`}
        >
          <input
            ref={fileInputRef}
            id="asset-file-input"
            type="file"
            multiple
            accept={ACCEPTED_ASSET_EXTENSIONS.join(',')}
            onChange={handleInputChange}
            className="sr-only"
          />

          <div className="mx-auto w-11 h-11 rounded-lg bg-[#1A242D] border border-[#283440] flex items-center justify-center text-[#4CC093] mb-4">
            <Upload className="w-5 h-5" aria-hidden="true" />
          </div>

          <p className="text-base font-medium text-[#EEF3F7]">
            {isReading
              ? 'Dosyalar okunuyor...'
              : 'Titan, karakter, teçhizat, harita, texture ve not dosyalarını buraya sürükleyin'}
          </p>
          <p className="mt-1.5 text-xs text-[#899BAE]">
            3B: {MODEL_EXTENSIONS.join(', ')} · Materyal: {MATERIAL_EXTENSIONS.join(', ')} · Texture:{' '}
            {TEXTURE_EXTENSIONS.join(', ')} · Not: {DOC_EXTENSIONS.join(', ')}
          </p>

          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={openFilePicker}
              disabled={isReading}
              className="px-5 py-2.5 text-sm font-medium text-[#E8EEF3] bg-[#1F2933] hover:bg-[#283542] border border-[#32404E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              Dosya Seç
            </button>
          </div>
        </div>

        {/* Rig & placeholder toggles */}
        <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3 text-xs text-[#B6C5D3]">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium text-[#DFF4EA]">
            <input
              type="checkbox"
              checked={packOptions.useProceduralRigs}
              onChange={(e) =>
                onUpdatePackOptions({
                  ...packOptions,
                  useProceduralRigs: e.target.checked,
                })
              }
              className="accent-[#3CA87F] w-4 h-4 rounded cursor-pointer"
            />
            <span>Tam rigli blok karakter + 3 Titan rigini kullan (önerilen)</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={packOptions.hidePlaceholderBody}
              onChange={(e) =>
                onUpdatePackOptions({
                  ...packOptions,
                  hidePlaceholderBody: e.target.checked,
                })
              }
              className="accent-[#3CA87F] w-4 h-4 rounded cursor-pointer"
            />
            <span>Yer tutucu karakter gövdesini kaldır (gizle)</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={packOptions.hidePlaceholderGear || gearCount > 0}
              disabled={gearCount > 0}
              onChange={(e) =>
                onUpdatePackOptions({
                  ...packOptions,
                  hidePlaceholderGear: e.target.checked,
                })
              }
              className="accent-[#3CA87F] w-4 h-4 rounded cursor-pointer disabled:opacity-70"
            />
            <span>
              Yer tutucu kılıç ve kınları kaldır
              {gearCount > 0 ? ' (teçhizat eklendiği için aktif)' : ''}
            </span>
          </label>
        </div>

        {warning && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 px-4 py-3 rounded-lg bg-[#271719] border border-[#5B2A2E] text-xs text-[#F2B1B1]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E36A6A]" aria-hidden="true" />
            <span>{warning}</span>
          </div>
        )}

        {/* Uploaded asset table (hairline separated, no nested cards) */}
        <div className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-4 pb-3 border-b border-[#222B35]">
            <h3 className="text-sm font-semibold text-[#E8EEF3]">Eklenen Varlıklar</h3>
            <p className="text-xs text-[#899BAE] tabular-nums">
              {coreFileCount} temel + {assets.length} özel ({modelCount} model
              {gearCount > 0 ? `, ${gearCount} teçhizat` : ''}, {textureCount} texture
              {extraCount > 0 ? `, ${extraCount} materyal/not` : ''})
              {assets.length > 0 ? ` · ${formatBytes(totalSizeBytes)}` : ''}
            </p>
          </div>

          {assets.length === 0 ? (
            <p className="py-8 text-sm text-[#7D90A3]">
              Henüz dosya eklenmedi. Örneğin{' '}
              <span className="font-mono text-[0.9em] text-[#A6B6C6]">Ağır Hantal Dev Titan (15m).glb</span>,{' '}
              <span className="font-mono text-[0.9em] text-[#A6B6C6]">Saf Akılsız Titan (15m).glb</span>,{' '}
              <span className="font-mono text-[0.9em] text-[#A6B6C6]">Küçük Hızlı Anormal Titan (5–7m).glb</span>{' '}
              ve <span className="font-mono text-[0.9em] text-[#A6B6C6]">erenyeager.glb</span>{' '}
              dosyalarınızı birlikte sürüklediğinizde boy ve rolleri otomatik atanır.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#202932] text-xs font-medium text-[#7D90A3]">
                    <th className="py-3 pr-3">Dosya</th>
                    <th className="py-3 px-2.5">ZIP Yolu</th>
                    <th className="py-3 px-2.5">Godot Ataması</th>
                    <th className="py-3 px-2.5">Konum / Boy</th>
                    <th className="py-3 px-2.5">Çarpan</th>
                    <th className="py-3 px-2.5 text-right">Boyut</th>
                    <th className="py-3 pl-2.5 text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1C242C]">
                  {assets.map((asset) => (
                    <tr key={asset.id} className="hover:bg-[#13191F] transition-colors">
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5 min-w-[160px]">
                          {asset.previewUrl ? (
                            <img
                              src={asset.previewUrl}
                              alt={`${asset.originalName} önizleme`}
                              className="w-9 h-9 rounded-md object-cover border border-[#283440] shrink-0 bg-[#0E1216]"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-md border border-[#283440] bg-[#161E26] flex items-center justify-center shrink-0">
                              {asset.kind === 'model' ? (
                                <Box className="w-4 h-4 text-[#4CC093]" aria-hidden="true" />
                              ) : asset.kind === 'material' ? (
                                <Layers className="w-4 h-4 text-[#C6B180]" aria-hidden="true" />
                              ) : asset.kind === 'doc' ? (
                                <FileText className="w-4 h-4 text-[#A9B9C8]" aria-hidden="true" />
                              ) : (
                                <ImageIcon className="w-4 h-4 text-[#8FB0C9]" aria-hidden="true" />
                              )}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p
                              title={asset.originalName}
                              className="text-xs font-medium text-[#EEF3F7] truncate max-w-[190px]"
                            >
                              {asset.originalName}
                            </p>
                            <p className="text-[11px] text-[#7D90A3]">{getKindLabel(asset.kind)}</p>
                          </div>
                        </div>
                      </td>

                      <td
                        title={`res://${asset.zipPath}`}
                        className="py-3 px-2.5 font-mono text-[11px] text-[#A8C4B8] whitespace-nowrap max-w-[190px] truncate"
                      >
                        res://{asset.zipPath}
                      </td>

                      <td className="py-3 px-2.5 whitespace-nowrap">
                        {asset.kind === 'model' ? (
                          <select
                            aria-label={`${asset.originalName} Godot rolü`}
                            value={asset.role}
                            onChange={(e) => onUpdateRole(asset.id, e.target.value as ModelRole)}
                            className="bg-[#182028] text-[#E8EEF3] text-xs border border-[#2C3845] focus:border-[#4CC093] rounded-md pl-2 pr-6 py-1.5 outline-none cursor-pointer max-w-[205px]"
                          >
                            <option value="none">Sadece Arşiv</option>
                            <option value="player">Player (1.75 m)</option>
                            <option value="gear">Teçhizat Parçası</option>
                            <option value="titan_heavy">Ağır Hantal Dev (15 m)</option>
                            <option value="titan_pure">Saf Akılsız Dev (15 m)</option>
                            <option value="titan_fast">Hızlı Anormal Dev (5–7 m)</option>
                            <option value="titan">Genel Titan (Yedek)</option>
                            <option value="wall">Dış Sur Modeli</option>
                            <option value="house">Ev Modeli (MultiMesh)</option>
                            <option value="prop">Kule / Prop Modeli</option>
                          </select>
                        ) : asset.kind === 'texture' ? (
                          <select
                            aria-label={`${asset.originalName} texture rolü`}
                            value={asset.textureRole ?? 'auto'}
                            onChange={(e) =>
                              onUpdateTextureRole(asset.id, e.target.value as TextureRole)
                            }
                            className="bg-[#182028] text-[#E8EEF3] text-xs border border-[#2C3845] focus:border-[#4CC093] rounded-md pl-2 pr-6 py-1.5 outline-none cursor-pointer max-w-[205px]"
                          >
                            {(Object.keys(TEXTURE_ROLE_LABELS) as TextureRole[]).map((tKey) => (
                              <option key={tKey} value={tKey}>
                                {TEXTURE_ROLE_LABELS[tKey]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs text-[#7D90A3]">
                            {asset.kind === 'material' ? 'Modelle Birlikte' : 'Arşiv Notu'}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-2.5 whitespace-nowrap">
                        {asset.kind === 'model' && asset.role === 'gear' ? (
                          <select
                            aria-label={`${asset.originalName} teçhizat konumu`}
                            value={asset.gearSlot}
                            onChange={(e) => onUpdateGearSlot(asset.id, e.target.value as GearSlot)}
                            className="bg-[#182028] text-[#E8EEF3] text-xs border border-[#2C3845] focus:border-[#4CC093] rounded-md pl-2 pr-6 py-1.5 outline-none cursor-pointer"
                          >
                            {(Object.keys(GEAR_SLOT_LABELS) as GearSlot[]).map((slotKey) => (
                              <option key={slotKey} value={slotKey}>
                                {GEAR_SLOT_LABELS[slotKey]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs text-[#8FA2B4] tabular-nums">
                            {asset.role === 'player'
                              ? 'ModelPivot · 1.75 m'
                              : asset.role === 'titan_heavy'
                              ? 'HEAVY_15M · 15.0 m'
                              : asset.role === 'titan_pure'
                              ? 'PURE_15M · 15.0 m'
                              : asset.role === 'titan_fast'
                              ? 'FAST_SMALL · 5–7 m'
                              : asset.role === 'titan'
                              ? 'Titan/Visuals · Yedek'
                              : asset.role === 'wall'
                              ? 'OuterWallRing'
                              : asset.role === 'house'
                              ? 'HousesMMI'
                              : asset.role === 'prop'
                              ? 'OuterPropsMMI'
                              : '—'}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-2.5 whitespace-nowrap">
                        {asset.kind === 'model' ? (
                          <input
                            type="number"
                            aria-label={`${asset.originalName} ölçeği`}
                            min={0.001}
                            max={50}
                            step={0.05}
                            value={asset.scale}
                            disabled={asset.role === 'none'}
                            onChange={(e) => {
                              const parsed = Number.parseFloat(e.target.value);
                              if (!Number.isNaN(parsed)) {
                                onUpdateScale(asset.id, Math.min(50, Math.max(0.001, parsed)));
                              }
                            }}
                            className="w-16 bg-[#182028] text-[#E8EEF3] text-xs font-mono tabular-nums border border-[#2C3845] focus:border-[#4CC093] rounded-md px-2 py-1.5 outline-none disabled:opacity-40"
                          />
                        ) : (
                          <span className="text-xs text-[#5E7082]">—</span>
                        )}
                      </td>

                      <td className="py-3 px-2.5 text-right font-mono text-xs text-[#B6C5D3] tabular-nums whitespace-nowrap">
                        {formatBytes(asset.sizeBytes)}
                      </td>

                      <td className="py-3 pl-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onRemoveAsset(asset.id)}
                          aria-label={`${asset.originalName} dosyasını kaldır`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium text-[#A9B9C8] hover:text-[#F29A9A] hover:bg-[#241A1D] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Kaldır</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
