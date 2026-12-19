const STEPS = [
  {
    number: '01',
    title: 'ZIP arşivini indirin ve açın',
    body: 'Tek tıkla indirilen aot_odm_prototype_godot4.zip dosyasını boş bir klasöre çıkartın (veya Godot Project Manager içinden doğrudan Import ZIP seçeneğini kullanın).',
  },
  {
    number: '02',
    title: 'Godot 4.8 ile içe aktarın',
    body: 'Godot 4.8 sürümünü açıp "Import" ile project.godot dosyasını seçin. Tüm autoload ve sahne bağlantıları hazırdır.',
  },
  {
    number: '03',
    title: 'F5 ile çalıştırın',
    body: 'Sahne doğrudan scenes/main.tscn üzerinden açılır. Karşınızda 3 Titan, kanca atılabilir kuleler, dış surlar ve hazır ODM karakter yer tutucusu bulunur.',
  },
  {
    number: '04',
    title: 'Harici .glb modeline geçiş',
    body: 'Modeliniz hazır olduğunda ModelPivot altındaki PlaceholderRig düğümünü gizleyip .glb sahnenizi ekleyin. AnimationTree içinden "Use External Animations" seçeneğini açmanız yeterlidir.',
  },
];

const CONTROLS = [
  { key: 'W / A / S / D', action: 'Yerde koşu, havada yön düzeltme' },
  { key: 'Fare', action: 'Kamera bakışı ve nişangah yönü' },
  { key: 'Sol Tık / J / C', action: '3’lü bıçak kombosu (bıçakları otomatik çeker)' },
  { key: 'X', action: 'Bıçakları çek / kına geri bırak' },
  { key: 'Q', action: 'Sol kanca atma ve salınım' },
  { key: 'Sağ Tık / E', action: 'Sağ kanca atma (çift kanca = orta nokta çekişi)' },
  { key: 'Shift / Space (havada)', action: 'Gaz boost ve dinamik FOV (75° → 95°)' },
  { key: 'F / Orta Tık', action: 'Kasırga bitirici kesme (COMBO_3)' },
  { key: 'L', action: 'En yakın Titan’ın diz eklemini kes (düşürme & kan)' },
  { key: 'R', action: 'Sahneyi ve Titanları sıfırla' },
  { key: 'Esc / Tab', action: 'Fare imlecini serbest bırak / kilitle' },
];

export function SetupGuide({ onOpenDoc }: { onOpenDoc: (path: string) => void }) {
  return (
    <section id="kurulum" className="scroll-mt-16 py-16 border-t border-[#222B35]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-medium tracking-wide text-[#4CC093] mb-2">Kurulum Rehberi</p>
          <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#F0F5F9]">
            İçe aktar, F5’e bas ve test et
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
          {STEPS.map((step) => (
            <div key={step.number} className="bg-[#141A20] border border-[#242E38] rounded-xl p-6">
              <p className="font-mono text-xs text-[#4CC093] mb-3 tabular-nums">{step.number}.</p>
              <h3 className="text-base font-semibold text-[#F0F5F9] mb-2">{step.title}</h3>
              <p className="text-sm text-[#96A7B8] leading-relaxed">{step.body}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 bg-[#141A20] border border-[#242E38] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#222B35]">
              <h3 className="text-base font-semibold text-[#F0F5F9]">Varsayılan kontroller</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#222B35] text-xs text-[#7D90A3]">
                    <th className="text-left font-medium px-6 py-3">Tuş / Giriş</th>
                    <th className="text-left font-medium px-6 py-3">İşlev</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D252E]">
                  {CONTROLS.map((row) => (
                    <tr key={row.key} className="hover:bg-[#182028] transition-colors">
                      <td className="px-6 py-3 font-mono text-xs text-[#E8EEF3] whitespace-nowrap">
                        {row.key}
                      </td>
                      <td className="px-6 py-3 text-[#A5B4C3]">{row.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#141A20] border border-[#242E38] rounded-xl p-6">
            <h3 className="text-base font-semibold text-[#F0F5F9] mb-2">
              PlaceholderRig & .glb dokümantasyonu
            </h3>
            <p className="text-sm text-[#96A7B8] leading-relaxed mb-5">
              Harici .glb karakter modeliniz gelene kadar MeshInstance3D düğümleriyle kurulmuş tam bir
              yer tutucu rig hazır olarak gelir. Kemik/pivot ölçüleri, eksen yönü (-Z ileri) ve özel
              animasyon isimleri dokümanda adım adım anlatılır.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onOpenDoc('docs/WORLD_STREAMER_KURULUM.txt')}
                className="px-4 py-2 text-xs font-medium text-[#E8EEF3] bg-[#1F2933] hover:bg-[#293643] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                WORLD_STREAMER_KURULUM.txt
              </button>
              <button
                type="button"
                onClick={() => onOpenDoc('docs/PLACEHOLDER_KURULUM.txt')}
                className="px-4 py-2 text-xs font-medium text-[#E8EEF3] bg-[#1F2933] hover:bg-[#293643] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                PLACEHOLDER_KURULUM.txt
              </button>
              <button
                type="button"
                onClick={() => onOpenDoc('README.txt')}
                className="px-4 py-2 text-xs font-medium text-[#4CC093] hover:text-[#7AD4B1] border border-[#242E38] hover:border-[#3CA87F] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                README.txt
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
