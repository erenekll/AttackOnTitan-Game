import { useMemo, useState } from 'react';
import { Check, Copy, Search } from 'lucide-react';
import {
  PROJECT_BUNDLE,
  type ProjectFileCategory,
  type ProjectFileEntry,
} from '../data/projectBundle';
import { formatBytes } from '../utils/odmPhysics';

const CATEGORIES: { id: 'all' | ProjectFileCategory; label: string }[] = [
  { id: 'all', label: 'Tümü' },
  { id: 'scene', label: 'Sahneler' },
  { id: 'script', label: 'Scriptler' },
  { id: 'texture', label: 'Dokular' },
  { id: 'config', label: 'Ayarlar' },
  { id: 'docs', label: 'Doküman' },
];

export function FileExplorer({
  activePath,
  onSelectPath,
}: {
  activePath: string;
  onSelectPath: (path: string) => void;
}) {
  const [category, setCategory] = useState<'all' | ProjectFileCategory>('all');
  const [query, setQuery] = useState('');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PROJECT_BUNDLE.files.filter((file) => {
      if (category !== 'all' && file.category !== category) return false;
      if (!q) return true;
      return (
        file.path.toLowerCase().includes(q) ||
        file.summary.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  const activeFile: ProjectFileEntry =
    PROJECT_BUNDLE.files.find((f) => f.path === activePath) ?? PROJECT_BUNDLE.files[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedPath(activeFile.path);
      window.setTimeout(() => {
        setCopiedPath((prev) => (prev === activeFile.path ? null : prev));
      }, 1800);
    } catch {
      setCopiedPath(null);
    }
  };

  const isBase64Image = activeFile.encoding === 'base64' && activeFile.path.endsWith('.png');
  const lines = isBase64Image ? [] : activeFile.content.split('\n');

  return (
    <section id="dosyalar" className="scroll-mt-16 py-16 border-t border-[#222B35]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-wide text-[#4CC093] mb-2">Arşiv İçeriği</p>
            <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#F0F5F9]">
              ZIP paketindeki tüm dosyaları inceleyin
            </h2>
            <p className="mt-2 text-sm text-[#96A7B8]">
              Aşağıdaki kaynak kodları indirilebilir arşivle birebir aynıdır ({PROJECT_BUNDLE.fileCount} dosya ·{' '}
              <span className="tabular-nums">{formatBytes(PROJECT_BUNDLE.zipSizeBytes)}</span>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#141A20] border border-[#242E38] rounded-lg">
            {CATEGORIES.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  category === tab.id
                    ? 'bg-[#22303C] text-[#F0F5F9]'
                    : 'text-[#8C9FB1] hover:text-[#E8EEF3]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 border border-[#242E38] rounded-xl overflow-hidden bg-[#11161B]">
          {/* File list sidebar */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#242E38] flex flex-col">
            <div className="p-3 border-b border-[#222B35]">
              <label htmlFor="file-search" className="sr-only">
                Dosya ara
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#6B7E91] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="file-search"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Dosya adı veya açıklama ara..."
                  className="w-full bg-[#0E1216] border border-[#242E38] rounded-lg pl-9 pr-3 py-2 text-xs text-[#E8EEF3] placeholder:text-[#66788A] focus:outline-none focus:border-[#3CA87F]"
                />
              </div>
            </div>

            <div className="max-h-[420px] lg:max-h-[540px] overflow-y-auto code-scroll p-2 space-y-0.5">
              {filteredFiles.length === 0 ? (
                <div className="py-10 px-4 text-center">
                  <p className="text-sm text-[#8C9FB1]">Aramayla eşleşen dosya bulunamadı.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setCategory('all');
                    }}
                    className="mt-3 px-3 py-1.5 text-xs font-medium text-[#4CC093] hover:text-[#7AD4B1] cursor-pointer"
                  >
                    Filtreyi temizle
                  </button>
                </div>
              ) : (
                filteredFiles.map((file) => {
                  const selected = file.path === activeFile.path;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => onSelectPath(file.path)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#1B262F] text-[#F0F5F9]'
                          : 'text-[#B5C3D0] hover:bg-[#171E25]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-medium truncate">{file.path}</span>
                        <span className="text-[11px] text-[#6B7E91] tabular-nums shrink-0">
                          {file.encoding === 'base64' ? formatBytes(file.sizeBytes) : `${file.lineCount} satır`}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#7D90A3] truncate">{file.summary}</p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Code / Texture preview pane */}
          <div className="lg:col-span-8 flex flex-col min-w-0">
            <div className="px-4 py-3 border-b border-[#222B35] bg-[#141A20] flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-xs font-medium text-[#F0F5F9] truncate">{activeFile.path}</p>
                <p className="text-[11px] text-[#7D90A3] tabular-nums mt-0.5">
                  {activeFile.encoding === 'base64' ? '256×256 PNG Doku' : `${activeFile.lineCount} satır`} ·{' '}
                  {formatBytes(activeFile.sizeBytes)} · {activeFile.summary}
                </p>
              </div>
              {!isBase64Image && (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E8EEF3] bg-[#1F2933] hover:bg-[#283542] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedPath === activeFile.path ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#4CC093]" aria-hidden="true" />
                      <span>Kopyalandı</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Kopyala</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {isBase64Image ? (
              <div className="max-h-[540px] min-h-[320px] flex flex-col items-center justify-center gap-4 bg-[#0C1014] p-8">
                <img
                  src={`data:image/png;base64,${activeFile.content}`}
                  alt={activeFile.summary}
                  className="w-64 h-64 rounded-lg border border-[#2A3540] object-cover"
                />
                <p className="text-xs text-[#899BAE] text-center max-w-md">
                  Dikişsiz (tileable) PBR doku dosyası ZIP arşivinde <span className="font-mono text-[#D5E0EB]">res://{activeFile.path}</span> yolunda yer alır ve <span className="font-mono text-[#D5E0EB]">titan_materials.gd</span> tarafından otomatik uygulanır.
                </p>
              </div>
            ) : (
              <div className="max-h-[540px] overflow-auto code-scroll bg-[#0C1014] p-4">
                <pre className="font-mono text-[12px] leading-6 text-[#D2DCE5]">
                  <code>
                    {lines.map((line, idx) => (
                      <div key={`${activeFile.path}-${idx}`} className="flex">
                        <span className="w-10 pr-4 text-right select-none text-[#4C5C6C] tabular-nums shrink-0">
                          {idx + 1}
                        </span>
                        <span className="whitespace-pre">{line || ' '}</span>
                      </div>
                    ))}
                  </code>
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
