import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Rotate3D, Shield, Sparkles, User, X } from 'lucide-react';
import {
  buildAttackTitanRig,
  updateAttackTitanAnimation,
} from '../three/aotRigs';
import {
  buildHumanShifterRig,
  buildShifterRigById,
  updateShifterAnimation,
  type ShifterTitanRig,
} from '../three/shifterRigs';
import {
  SHIFTER_ORDER,
  SHIFTER_ROSTER,
  type ShifterFormPreview,
  type ShifterId,
} from '../utils/shifterTitans';

interface CharacterSelectModalProps {
  open: boolean;
  selectedId: ShifterId;
  onConfirm: (id: ShifterId) => void;
  onClose: () => void;
}

function disposeTree(obj: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  obj.traverse((c) => {
    if (c instanceof THREE.Mesh) {
      if (c.geometry) geos.add(c.geometry);
      const list = Array.isArray(c.material) ? c.material : [c.material];
      for (const m of list) {
        if (!m) continue;
        mats.add(m);
        if (m instanceof THREE.MeshStandardMaterial) {
          if (m.map) texs.add(m.map);
          if (m.normalMap) texs.add(m.normalMap);
          if (m.roughnessMap) texs.add(m.roughnessMap);
        }
      }
    }
  });
  texs.forEach((t) => t.dispose());
  mats.forEach((m) => m.dispose());
  geos.forEach((g) => g.dispose());
}

export function CharacterSelectModal({
  open,
  selectedId,
  onConfirm,
  onClose,
}: CharacterSelectModalProps) {
  const [activeId, setActiveId] = useState<ShifterId>(selectedId);
  const [previewForm, setPreviewForm] = useState<ShifterFormPreview>('titan');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<{
    activeId: ShifterId;
    previewForm: ShifterFormPreview;
    swapModel?: (id: ShifterId, form: ShifterFormPreview) => void;
  }>({ activeId: selectedId, previewForm: 'titan' });

  useEffect(() => {
    if (open) {
      setActiveId(selectedId);
      setPreviewForm('titan');
    }
  }, [open, selectedId]);

  useEffect(() => {
    stateRef.current.activeId = activeId;
    stateRef.current.previewForm = previewForm;
    stateRef.current.swapModel?.(activeId, previewForm);
  }, [activeId, previewForm]);

  useEffect(() => {
    if (!open) return;
    const container = stageRef.current;
    if (!container) return;

    const w = Math.max(container.clientWidth, 280);
    const h = Math.max(container.clientHeight, 280);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 220);
    camera.position.set(0, 1.48, 6.2);

    // Three-point dramatic studio lighting matching Shiganshina evening rim
    scene.add(new THREE.HemisphereLight(0xd8e8fa, 0x3b332c, 0.90));
    const keyLight = new THREE.DirectionalLight(0xfff0d4, 2.3);
    keyLight.position.set(5, 8, 7);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x7ac8ff, 1.2);
    rimLight.position.set(-6, 5, -5);
    scene.add(rimLight);
    const accentLight = new THREE.PointLight(0x4bff88, 0.85, 18);
    accentLight.position.set(0, 2.4, 3.0);
    scene.add(accentLight);

    // Compact stone pedestal turntable base (fits cleanly inside center stage)
    const pedestalGroup = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.32, 0.14, 44),
      new THREE.MeshStandardMaterial({ color: 0x1e252e, roughness: 0.72, metalness: 0.25 })
    );
    disc.position.y = -0.07;
    pedestalGroup.add(disc);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x4bff88 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.20, 0.022, 8, 56), ringMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.01;
    pedestalGroup.add(ring);
    scene.add(pedestalGroup);

    const modelHolder = new THREE.Group();
    scene.add(modelHolder);

    let currentObject: THREE.Object3D | null = null;
    let currentAttackRig: ReturnType<typeof buildAttackTitanRig> | null = null;
    let currentShifterRig: ShifterTitanRig | null = null;
    let yaw = 0.18;
    let autoSpin = true;
    let dragging = false;
    let lastX = 0;

    const loadPreviewModel = (id: ShifterId, form: ShifterFormPreview) => {
      if (currentObject) {
        modelHolder.remove(currentObject);
        disposeTree(currentObject);
        currentObject = null;
        currentAttackRig = null;
        currentShifterRig = null;
      }

      // Reset turntable to heroic front 3/4 view on every character/form switch!
      yaw = 0.16;
      autoSpin = true;

      const def = SHIFTER_ROSTER[id];
      const accentColor = new THREE.Color(def.accentHex);
      ringMat.color.copy(accentColor);
      accentLight.color.copy(accentColor);

      let obj: THREE.Object3D;
      if (form === 'human') {
        obj = buildHumanShifterRig(id, 1);
        obj.rotation.y = Math.PI;
      } else if (id === 'attack') {
        const atk = buildAttackTitanRig(15.0);
        currentAttackRig = atk;
        obj = atk.root;
        obj.rotation.y = Math.PI;
      } else {
        const sh = buildShifterRigById(id, def.stats.heightM);
        currentShifterRig = sh;
        obj = sh.root;
        obj.rotation.y = Math.PI;
      }

      // Normalize ANY model (1.75m Human, 14m Female, 60m Colossal) to crisp 2.65m pedestal height
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const normScale = size.y > 0.01 ? 2.65 / size.y : 1;
      obj.scale.multiplyScalar(normScale);
      obj.position.set(-center.x * normScale, -box.min.y * normScale, -center.z * normScale);

      modelHolder.add(obj);
      currentObject = obj;
    };

    stateRef.current.swapModel = loadPreviewModel;
    loadPreviewModel(stateRef.current.activeId, stateRef.current.previewForm);

    const onDown = (e: PointerEvent) => {
      dragging = true;
      autoSpin = false;
      lastX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      yaw += dx * 0.012;
    };
    const onUp = () => {
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const ro = new ResizeObserver(() => {
      const nw = Math.max(container.clientWidth, 280);
      const nh = Math.max(container.clientHeight, 280);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    let disposed = false;
    let rafId = 0;
    let lastMs = performance.now();
    let t = 0;

    const animate = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
      lastMs = now;
      t += dt;

      if (autoSpin) yaw = 0.16 + Math.sin(t * 0.55) * 0.28;
      modelHolder.rotation.y = yaw;
      pedestalGroup.rotation.y = yaw * 0.35;

      if (currentAttackRig) {
        updateAttackTitanAnimation(currentAttackRig, {
          time: t,
          speed: 0,
          sprinting: false,
          skill: 'NONE',
          skillProgress: 0,
          hardeningGlow: 0,
          dt,
        });
      } else if (currentShifterRig) {
        updateShifterAnimation(currentShifterRig, {
          time: t,
          speed: 0,
          sprinting: false,
          action: 'NONE',
          actionProgress: 0,
          hardeningLevel: 0,
          dt,
        });
      }

      camera.lookAt(0, 1.32, 0);
      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };
    animate();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      stateRef.current.swapModel = undefined;
      if (currentObject) disposeTree(currentObject);
      envTarget.dispose();
      renderer.dispose();
    };
  }, [open]);

  if (!open) return null;

  const def = SHIFTER_ROSTER[activeId];
  const skills = previewForm === 'titan' ? def.titanSkills : def.humanSkills;

  return (
    <div
      data-testid="character-select-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#070A0E]/92 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Karakter Seçimi — İnsan ve Titan Formu"
    >
      <div className="relative w-full max-w-6xl max-h-[92vh] overflow-hidden rounded-xl border border-[#2B3744] bg-[#0D1319] shadow-2xl flex flex-col">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4 border-b border-[#1E2833] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span
              className="h-6 w-1.5 rounded-sm"
              style={{ backgroundColor: def.accentHex }}
              aria-hidden="true"
            />
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#F3F7FB]">
                Shifter Seçimi — İnsan &amp; Titan Formu
              </h2>
              <p className="text-[11px] text-[#8DA0B3]">
                Modeli fareyle sürükleyip 360° incele, dönüşüm öncesi tüm istatistik ve yetenekleri gör.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-[#161F28] border border-[#2B3744] text-[#9CB0C4] hover:text-white hover:border-[#4CC093]/60 cursor-pointer"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main 3-column tactical stage */}
        <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr_320px] flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
          {/* Left column: Shifter cards */}
          <div className="border-b lg:border-b-0 lg:border-r border-[#1E2833] p-3 flex lg:flex-col gap-2 overflow-x-auto lg:overflow-y-auto">
            {SHIFTER_ORDER.map((id) => {
              const item = SHIFTER_ROSTER[id];
              const isSelected = id === activeId;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`shifter-card-${id}`}
                  onClick={() => setActiveId(id)}
                  className={`text-left rounded-lg border px-3 py-2.5 transition-colors shrink-0 min-w-[160px] lg:min-w-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[#16212C] border-[#4CC093]/70'
                      : 'bg-[#0F161D] border-[#1E2833] hover:bg-[#141D26] hover:border-[#2C3A48]'
                  }`}
                  style={isSelected ? { borderColor: item.accentHex } : undefined}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-bold text-[#F2F6FA]">
                      {item.titanName}
                    </span>
                    <span
                      className="font-mono text-[11px] font-bold tabular-nums"
                      style={{ color: item.accentHex }}
                    >
                      {item.stats.heightM}m
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#98ACC0]">
                    {item.humanName}
                  </div>
                  <div className="mt-1 text-[10px] font-medium tracking-wide uppercase text-[#73889E]">
                    {item.archetype}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Center column: Live 3D Turntable + Form toggle */}
          <div className="relative flex flex-col bg-gradient-to-b from-[#131B24] via-[#0F151D] to-[#0A0E13] min-h-[340px] lg:min-h-0">
            {/* Form switch */}
            <div className="absolute top-3.5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 rounded-lg bg-[#0A0F14]/90 border border-[#283543] p-1">
              <button
                type="button"
                data-testid="form-toggle-human"
                onClick={() => setPreviewForm('human')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  previewForm === 'human'
                    ? 'bg-[#2C3F52] text-white'
                    : 'text-[#8DA0B3] hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>İnsan Formu</span>
              </button>
              <button
                type="button"
                data-testid="form-toggle-titan"
                onClick={() => setPreviewForm('titan')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  previewForm === 'titan'
                    ? 'text-[#07110B]'
                    : 'text-[#8DA0B3] hover:text-white'
                }`}
                style={previewForm === 'titan' ? { backgroundColor: def.accentHex } : undefined}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Titan Formu</span>
              </button>
            </div>

            <div ref={stageRef} className="w-full flex-1 min-h-[320px]" />

            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 text-[11px] text-[#7E92A6]">
              <Rotate3D className="w-3.5 h-3.5" />
              <span>
                {previewForm === 'titan'
                  ? `${def.titanName} (${def.stats.heightM}m)`
                  : `${def.humanName} (1.75m)`}
                {' · Sürükleyerek döndür'}
              </span>
            </div>
          </div>

          {/* Right column: Stats, Nape Trait, Skills, Confirm */}
          <div className="border-t lg:border-t-0 lg:border-l border-[#1E2833] p-4 flex flex-col gap-3.5 overflow-y-auto bg-[#0B1016]">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-lg font-bold text-[#F4F8FC]">
                  {previewForm === 'titan' ? def.titanName : def.humanName}
                </h3>
                <span
                  className="font-mono text-xs font-bold tabular-nums"
                  style={{ color: def.accentHex }}
                >
                  {previewForm === 'titan' ? `${def.stats.heightM}m` : '1.75m'}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#9DB0C4]">
                {previewForm === 'titan' ? def.summary : def.humanSummary}
              </p>
            </div>

            {previewForm === 'titan' ? (
              <div className="space-y-2 border-t border-[#1C2630] pt-3">
                {[
                  { label: 'Can (HP)', val: def.stats.maxHp.toLocaleString('tr-TR'), pct: def.stats.hpBarPct, color: '#4CC093' },
                  { label: 'Zırh / Savunma', val: `%${def.stats.defensePct}`, pct: def.stats.armorBarPct, color: def.accentHex },
                  { label: 'Hız', val: def.stats.speedRating, pct: def.stats.speedBarPct, color: '#68D5FF' },
                  { label: 'Dayanıklılık', val: `${def.stats.maxStamina}`, pct: def.stats.staminaBarPct, color: '#F2C15A' },
                ].map((bar) => (
                  <div key={bar.label}>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-[#8EA2B5]">{bar.label}</span>
                      <span className="font-mono font-semibold text-[#EAF1F7] tabular-nums">
                        {bar.val}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-sm bg-[#1A242E] overflow-hidden">
                      <div
                        className="h-full rounded-sm transition-all duration-300"
                        style={{ width: `${bar.pct}%`, backgroundColor: bar.color }}
                      />
                    </div>
                  </div>
                ))}
                <div className="mt-2 flex items-start gap-2 rounded-md border border-[#24303B] bg-[#121922] px-2.5 py-2 text-[11px] text-[#C8D6E3]">
                  <Shield className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: def.accentHex }} />
                  <span>
                    <strong className="text-[#F0F5FA]">Ense:</strong> {def.stats.napeTrait}
                  </span>
                </div>
              </div>
            ) : (
              <div className="border-t border-[#1C2630] pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#7E92A6] mb-2">
                  İnsan Formu Özellikleri
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {def.humanTraits.map((tr) => (
                    <div
                      key={tr}
                      className="rounded-md border border-[#1E2833] bg-[#111821] px-2.5 py-1.5 text-xs text-[#D5E1EC]"
                    >
                      {tr}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Skills */}
            <div className="border-t border-[#1C2630] pt-3 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#7E92A6] mb-2">
                Yetenekler ({previewForm === 'titan' ? 'Titan' : 'İnsan'})
              </p>
              <div className="space-y-1.5">
                {skills.map((sk) => (
                  <div
                    key={`${previewForm}-${sk.key}-${sk.name}`}
                    className="rounded-md border border-[#1E2833] bg-[#111820] px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#EFF4F9]">{sk.name}</span>
                      <span
                        className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-[#1B2632]"
                        style={{ color: def.accentHex }}
                      >
                        {sk.key}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#94A8BC]">{sk.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              data-testid="confirm-character-btn"
              onClick={() => onConfirm(activeId)}
              className="w-full rounded-lg py-2.5 text-sm font-bold text-[#07110B] transition-opacity hover:opacity-90 cursor-pointer"
              style={{ backgroundColor: def.accentHex }}
            >
              {def.titanName} ile Oyna
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
