import { useEffect, useRef, useState } from 'react';
import { Check, Download } from 'lucide-react';
import { PROJECT_BUNDLE } from './data/projectBundle';
import { formatBytes } from './utils/odmPhysics';
import { triggerZipDownload } from './utils/zipBuilder';
import {
  DEFAULT_PACK_OPTIONS,
  mergeBundleWithCustomAssets,
  type AssetPackOptions,
  type CustomAssetItem,
  type GearSlot,
  type ModelRole,
  type TextureRole,
} from './utils/customAssets';
import { LiveArena } from './components/LiveArena';
import { AssetUploader } from './components/AssetUploader';
import { SceneHierarchy } from './components/SceneHierarchy';
import { FileExplorer } from './components/FileExplorer';
import { OdmSimulator } from './components/OdmSimulator';
import { SetupGuide } from './components/SetupGuide';

const HERO_IMAGE = '/src/assets/images/walled_city_rooftops_1797637666469.jpg';

export default function App() {
  const [activeFilePath, setActiveFilePath] = useState('scripts/player_controller.gd');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);
  const [customAssets, setCustomAssets] = useState<CustomAssetItem[]>([]);
  const [packOptions, setPackOptions] = useState<AssetPackOptions>(DEFAULT_PACK_OPTIONS);
  const assetsRef = useRef<CustomAssetItem[]>([]);

  useEffect(() => {
    assetsRef.current = customAssets;
  }, [customAssets]);

  useEffect(() => {
    return () => {
      for (const item of assetsRef.current) {
        if (item.previewUrl) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
    };
  }, []);

  const totalZipFileCount =
    PROJECT_BUNDLE.fileCount + customAssets.length + (customAssets.length > 0 ? 1 : 0);

  const handleAddAssets = (items: CustomAssetItem[]) => {
    setCustomAssets((prev) => [...prev, ...items]);
  };

  const handleUpdateRole = (id: string, role: ModelRole) => {
    setCustomAssets((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          return { ...item, role };
        }
        if (
          [
            'player',
            'titan',
            'titan_heavy',
            'titan_pure',
            'titan_fast',
            'wall',
            'house',
          ].includes(role) &&
          item.role === role
        ) {
          return { ...item, role: 'none' };
        }
        return item;
      })
    );
  };

  const handleUpdateTextureRole = (id: string, textureRole: TextureRole) => {
    setCustomAssets((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          return { ...item, textureRole };
        }
        if (textureRole !== 'auto' && item.kind === 'texture' && item.textureRole === textureRole) {
          return { ...item, textureRole: 'auto' };
        }
        return item;
      })
    );
  };

  const handleUpdateGearSlot = (id: string, gearSlot: GearSlot) => {
    setCustomAssets((prev) =>
      prev.map((item) => (item.id === id ? { ...item, gearSlot } : item))
    );
  };

  const handleUpdateScale = (id: string, scale: number) => {
    setCustomAssets((prev) =>
      prev.map((item) => (item.id === id ? { ...item, scale } : item))
    );
  };

  const handleRemoveAsset = (id: string) => {
    setCustomAssets((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleClearAllAssets = () => {
    setCustomAssets((prev) => {
      for (const item of prev) {
        if (item.previewUrl) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
      return [];
    });
    setPackOptions(DEFAULT_PACK_OPTIONS);
  };

  const handleDownloadZip = () => {
    const mergedFiles = mergeBundleWithCustomAssets(
      PROJECT_BUNDLE.files,
      customAssets,
      packOptions
    );
    const byteSize = triggerZipDownload(PROJECT_BUNDLE.zipName, mergedFiles);
    const extraText =
      customAssets.length > 0 ? ` (${customAssets.length} özel varlık dahil)` : '';
    setDownloadFeedback(
      `${PROJECT_BUNDLE.zipName} oluşturuldu ve indiriliyor (${mergedFiles.length} dosya${extraText} · ${formatBytes(byteSize)}).`
    );
    window.setTimeout(() => setDownloadFeedback(null), 5000);
  };

  const openFileInExplorer = (path: string) => {
    setActiveFilePath(path);
    const el = document.getElementById('dosyalar');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-[#0E1216] text-[#E8EEF3]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#0E1216]/92 backdrop-blur-md border-b border-[#202932]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#paket"
            className="font-display text-lg font-bold tracking-tight text-[#F4F7FA] whitespace-nowrap shrink-0"
          >
            Scout ODM Kit
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#96A7B8]">
            <a href="#test" className="text-[#E8EEF3] hover:text-[#4CC093] transition-colors whitespace-nowrap shrink-0">
              Canlı Test
            </a>
            <a href="#varliklar" className="hover:text-[#F4F7FA] transition-colors whitespace-nowrap shrink-0">
              Varlıklar
            </a>
            <a href="#hiyerarsi" className="hover:text-[#F4F7FA] transition-colors whitespace-nowrap shrink-0">
              Hiyerarşi
            </a>
            <a href="#dosyalar" className="hover:text-[#F4F7FA] transition-colors whitespace-nowrap shrink-0">
              Dosyalar
            </a>
            <a href="#simulator" className="hover:text-[#F4F7FA] transition-colors whitespace-nowrap shrink-0">
              Simülatör
            </a>
            <a href="#kurulum" className="hover:text-[#F4F7FA] transition-colors whitespace-nowrap shrink-0">
              Kurulum
            </a>
          </nav>

          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B120F] bg-[#3CA87F] hover:bg-[#4CC093] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ZIP İndir</span>
          </button>
        </div>
      </header>

      <main>
        <LiveArena onDownloadZip={handleDownloadZip} />

        {/* Package overview section */}
        <section id="paket" className="pt-8 pb-14 border-t border-[#1D252E]">
          <div className="max-w-7xl mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center py-4 lg:pr-4">
                <p className="text-xs font-medium tracking-wide text-[#4CC093] mb-3">
                  Godot 4.8 · Shiganshina WorldStreamer · ENet Multiplayer
                </p>
                <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#F4F7FA] leading-[1.12]">
                  Shingeki: Kanatlar — 3D AoT ODM prototipi
                </h2>
                <p className="mt-5 text-base text-[#9FB0C1] leading-relaxed max-w-xl">
                  Özgün AoT ana menü arayüzü, ENet çok oyunculu Host/Katıl desteği, 3 varyantta
                  çoğaltılmış Titan dalgaları (6–24 dev), Levi tarzı geliştirilmiş animasyonlar ve
                  MultiMeshInstance3D tabanlı FPS korumalı Shiganshina harita oluşturucu tek ZIP’te.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={handleDownloadZip}
                    className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-[#0B120F] bg-[#3CA87F] hover:bg-[#4CC093] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>aot_odm_prototype_godot4.zip İndir</span>
                  </button>
                  <a
                    href="#varliklar"
                    className="px-4 py-3 text-sm font-medium text-[#C9D5E1] hover:text-[#F4F7FA] transition-colors whitespace-nowrap shrink-0"
                  >
                    Model / teçhizat yükle
                  </a>
                </div>

                {downloadFeedback && (
                  <p
                    role="status"
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#4CC093]"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{downloadFeedback}</span>
                  </p>
                )}

                <p className="mt-4 text-xs text-[#7D90A3] tabular-nums">
                  {totalZipFileCount} dosya
                  {customAssets.length > 0 ? ` (${customAssets.length} özel varlık dahil)` : ''} ·
                  Tarayıcıda doğrudan üretilir · Godot 4.8 mouse dönüşü düzeltildi
                </p>
              </div>

              <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-[#242E38] min-h-[280px] lg:min-h-[360px] bg-[#141A20]">
                {heroImgFailed ? (
                  <div className="w-full h-full flex items-end p-8 bg-gradient-to-br from-[#17212A] via-[#121920] to-[#1A2D26]">
                    <p className="text-sm text-[#B5C3D0]">
                      Surlarla çevrili 3D test arenası — kuleler, dış duvarlar ve 3 Titan
                    </p>
                  </div>
                ) : (
                  <>
                    <img
                      src={HERO_IMAGE}
                      alt="Surlarla çevrili taş şehir çatıları ve saat kulesi konsept görünümü"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover lg:h-full"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0E1216]/85 via-[#0E1216]/25 to-transparent" />
                    <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                      <div>
                        <p className="text-xs font-medium text-[#E8EEF3]">scenes/main.tscn</p>
                        <p className="text-xs text-[#B5C3D0] mt-0.5">
                          50m sur · WorldStreamer · 15m &amp; 5–7m Titanlar · 1.75m İzci
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Clean unboxed 4-column summary strip */}
            <div className="mt-12 pt-8 border-t border-[#222B35] grid grid-cols-2 lg:grid-cols-4 gap-8">
              <div>
                <p className="text-xs text-[#7D90A3]">Harita & Streaming</p>
                <p className="mt-1 text-lg font-semibold text-[#F0F5F9]">WorldStreamer</p>
                <p className="mt-1 text-xs text-[#8C9FB1]">50m sur, MultiMeshInstance3D ve frame bütçesi</p>
              </div>
              <div>
                <p className="text-xs text-[#7D90A3]">Çok Oyunculu</p>
                <p className="mt-1 text-lg font-semibold text-[#F0F5F9]">ENet UDP</p>
                <p className="mt-1 text-xs text-[#8C9FB1]">Host / IP ile Katıl, 20 Hz oyuncu ve dev sync</p>
              </div>
              <div>
                <p className="text-xs text-[#7D90A3]">Dev Dalgası</p>
                <p className="mt-1 text-lg font-semibold text-[#F0F5F9] tabular-nums">12 Titan (3–24)</p>
                <p className="mt-1 text-xs text-[#8C9FB1]">Normal, Anormal ve Hızlı Küçük varyantları</p>
              </div>
              <div>
                <p className="text-xs text-[#7D90A3]">AoT Animasyon</p>
                <p className="mt-1 text-lg font-semibold text-[#F0F5F9] tabular-nums">Helisel Slash</p>
                <p className="mt-1 text-xs text-[#8C9FB1]">Hıza bağlı pelerin dalgası ve 720° dönüş</p>
              </div>
            </div>
          </div>
        </section>

        <AssetUploader
          assets={customAssets}
          packOptions={packOptions}
          coreFileCount={PROJECT_BUNDLE.fileCount}
          onAddAssets={handleAddAssets}
          onUpdateRole={handleUpdateRole}
          onUpdateTextureRole={handleUpdateTextureRole}
          onUpdateGearSlot={handleUpdateGearSlot}
          onUpdateScale={handleUpdateScale}
          onUpdatePackOptions={setPackOptions}
          onRemoveAsset={handleRemoveAsset}
          onClearAll={handleClearAllAssets}
          onDownloadZip={handleDownloadZip}
        />
        <SceneHierarchy onOpenFile={openFileInExplorer} />
        <FileExplorer activePath={activeFilePath} onSelectPath={setActiveFilePath} />
        <OdmSimulator />
        <SetupGuide onOpenDoc={openFileInExplorer} />
      </main>

      <footer className="border-t border-[#202932] py-8 mt-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#7D90A3]">
          <p>Scout ODM Kit · Godot 4.8 GDScript prototip paketi</p>
          <button
            type="button"
            onClick={handleDownloadZip}
            className="text-[#4CC093] hover:text-[#7AD4B1] transition-colors cursor-pointer"
          >
            {PROJECT_BUNDLE.zipName} indir ({totalZipFileCount} dosya)
          </button>
        </div>
      </footer>
    </div>
  );
}
