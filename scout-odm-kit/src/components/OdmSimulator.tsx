import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { ODM_CONSTANTS, simulateOdmFrame } from '../utils/odmPhysics';
import { KASIRGA_PHASE_LABELS_TR } from '../utils/kasirgaKinetics';

const STATE_LABELS: Record<string, string> = {
  IDLE: 'Bekleme',
  RUN: 'Koşu',
  AIR_GLIDE: 'Hava Süzülme',
  GRAPPLE_PULL: 'Kanca Çekişi',
  SPIN_SLASH: 'Dönerek Kesme',
};

export function OdmSimulator() {
  const [speed, setSpeed] = useState(18);
  const [verticalVelocity, setVerticalVelocity] = useState(4);
  const [lateralVelocity, setLateralVelocity] = useState(0);
  const [onFloor, setOnFloor] = useState(false);
  const [leftHook, setLeftHook] = useState(true);
  const [rightHook, setRightHook] = useState(true);
  const [isBoosting, setIsBoosting] = useState(true);
  const [isSlashing, setIsSlashing] = useState(false);
  const [kasirgaHoldTime, setKasirgaHoldTime] = useState(0);
  const [gasPct, setGasPct] = useState(100);
  const [obstacleCancel, setObstacleCancel] = useState(false);
  const [holdingButton, setHoldingButton] = useState(false);
  const holdTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!holdingButton) {
      if (holdTimerRef.current !== null) {
        window.clearInterval(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      return;
    }
    holdTimerRef.current = window.setInterval(() => {
      setKasirgaHoldTime((prev) => Math.min(1.8, Number((prev + 0.05).toFixed(2))));
      setGasPct((prev) => Math.max(0, Number((prev - 1.1).toFixed(1))));
    }, 50);
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearInterval(holdTimerRef.current);
        holdTimerRef.current = null;
      }
    };
  }, [holdingButton]);

  const effectiveHoldTime = obstacleCancel ? 0 : kasirgaHoldTime;
  const sim = useMemo(
    () =>
      simulateOdmFrame({
        speed,
        verticalVelocity,
        lateralVelocity,
        onFloor,
        leftHookActive: leftHook,
        rightHookActive: rightHook,
        isBoosting,
        isSlashing,
        kasirgaHoldTime: effectiveHoldTime,
        gasPct,
      }),
    [speed, verticalVelocity, lateralVelocity, onFloor, leftHook, rightHook, isBoosting, isSlashing, effectiveHoldTime, gasPct]
  );

  const resetDefaults = () => {
    setSpeed(18);
    setVerticalVelocity(4);
    setLateralVelocity(0);
    setOnFloor(false);
    setLeftHook(true);
    setRightHook(true);
    setIsBoosting(true);
    setIsSlashing(false);
    setKasirgaHoldTime(0);
    setGasPct(100);
    setObstacleCancel(false);
    setHoldingButton(false);
  };

  // SVG vector geometry mapping
  const cx = 250;
  const cy = 225;
  const leftAnchor = { x: cx + sim.leftAnchor.x * 4.2, y: cy + sim.leftAnchor.y * 4.2 };
  const rightAnchor = { x: cx + sim.rightAnchor.x * 4.2, y: cy + sim.rightAnchor.y * 4.2 };
  const pullSvg = sim.pullTarget
    ? { x: cx + sim.pullTarget.x * 4.2, y: cy + sim.pullTarget.y * 4.2 }
    : null;
  const halfFovRad = ((sim.fovDeg / 2) * Math.PI) / 180;
  const coneLen = 155;
  const coneX = Math.sin(halfFovRad) * coneLen;
  const coneY = Math.cos(halfFovRad) * coneLen;
  const playerTiltVisual = sim.state === 'SPIN_SLASH' ? 24 : sim.rollDeg * 0.7;

  const pullModeLabel =
    sim.pullMode === 'MIDPOINT'
      ? 'İki Noktanın Ortası'
      : sim.pullMode === 'LEFT'
      ? 'Sol Kanca Çekişi'
      : sim.pullMode === 'RIGHT'
      ? 'Sağ Kanca Çekişi'
      : 'Serbest Hareket';

  return (
    <section id="simulator" className="scroll-mt-16 py-16 border-t border-[#222B35]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-wide text-[#4CC093] mb-2">Fizik & Animasyon Testi</p>
            <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#F0F5F9]">
              Etkileşimli ODM davranış simülatörü
            </h2>
            <p className="mt-2 text-sm text-[#96A7B8]">
              GDScript içindeki çift kanca orta nokta çekişi, dinamik FOV (75° → 95°), ModelPivot eğim açıları
              ve 22 m/s ense kesme eşiği burada birebir hesaplanır.
            </p>
          </div>
          <button
            type="button"
            onClick={resetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#C9D5E1] bg-[#141A20] border border-[#242E38] hover:bg-[#1B232C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Varsayılana Dön</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Tactical vector diagram */}
          <div className="lg:col-span-7 bg-[#141A20] border border-[#242E38] rounded-xl p-6 flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#222B35]">
              <span className="text-sm font-medium text-[#F0F5F9]">
                Durum: <span className="font-mono text-[#4CC093]" data-testid="sim-state">{sim.state}</span>{' '}
                <span className="text-xs text-[#7D90A3]">· {STATE_LABELS[sim.state]}</span>
              </span>
              <span
                className={`text-xs font-medium tabular-nums ${
                  sim.napeCutAllowed ? 'text-[#4CC093]' : 'text-[#E36A6A]'
                }`}
                data-testid="sim-nape-status"
              >
                {sim.napeCutAllowed
                  ? `Ense Kesilebilir (${sim.effectiveSpeed.toFixed(1)} ≥ ${ODM_CONSTANTS.minNapeSlashSpeed} m/s)`
                  : `Hız Yetersiz (${sim.effectiveSpeed.toFixed(1)} < ${ODM_CONSTANTS.minNapeSlashSpeed} m/s)`}
              </span>
            </div>

            <div className="my-4 bg-[#0D1216] border border-[#1E2730] rounded-lg overflow-hidden">
              <svg
                viewBox="0 0 500 290"
                className="w-full h-auto block"
                role="img"
                aria-label="ODM çift kanca vektör ve kamera FOV diyagramı"
              >
                {/* Subtle tactical grid */}
                <defs>
                  <pattern id="odm-grid" width="25" height="25" patternUnits="userSpaceOnUse">
                    <path d="M 25 0 L 0 0 0 25" fill="none" stroke="#182028" strokeWidth="1" />
                  </pattern>
                </defs>
                <rect width="500" height="290" fill="url(#odm-grid)" />

                {/* Radial speed lines driven by Kasırga speedLineIntensity */}
                {sim.speedLineIntensity > 0.04 &&
                  Array.from({ length: 18 }).map((_, i) => {
                    const a = (i / 18) * Math.PI * 2;
                    const inner = 78 - sim.speedLineIntensity * 24 + (i % 3) * 8;
                    const outer = 240;
                    return (
                      <line
                        key={i}
                        x1={cx + Math.cos(a) * inner}
                        y1={cy + Math.sin(a) * inner}
                        x2={cx + Math.cos(a) * outer}
                        y2={cy + Math.sin(a) * outer}
                        stroke={sim.overdriveActive ? '#F5C55C' : '#5AD6F5'}
                        strokeOpacity={Math.min(0.75, sim.speedLineIntensity * 0.72)}
                        strokeWidth={1 + sim.speedLineIntensity * 1.4}
                      />
                    );
                  })}

                {/* Dynamic Camera FOV Cone */}
                <polygon
                  points={`${cx},${cy} ${cx - coneX},${cy - coneY} ${cx + coneX},${cy - coneY}`}
                  fill="rgba(60, 168, 127, 0.08)"
                  stroke="rgba(76, 192, 147, 0.32)"
                  strokeDasharray="4 4"
                  strokeWidth="1.2"
                />
                <rect x="10" y="258" width="136" height="22" rx="4" fill="#0D1216" fillOpacity="0.86" stroke="#24303B" />
                <text x="18" y="273" textAnchor="start" fill="#7AD4B1" fontSize="11" fontFamily="JetBrains Mono">
                  Kamera FOV: {sim.fovDeg.toFixed(1)}°
                </text>

                {/* Buildings / hook towers */}
                <rect x={leftAnchor.x - 24} y={leftAnchor.y - 26} width="32" height="190" rx="3" fill="#1D2630" stroke="#313F4E" />
                <rect x={rightAnchor.x - 8} y={rightAnchor.y - 26} width="32" height="190" rx="3" fill="#1D2630" stroke="#313F4E" />

                {/* Hook anchor dots */}
                <circle cx={leftAnchor.x} cy={leftAnchor.y} r="5" fill={leftHook ? '#4CC093' : '#4E5E6E'} />
                <text x={leftAnchor.x - 8} y={leftAnchor.y - 34} textAnchor="middle" fill="#8C9FB1" fontSize="10" fontFamily="JetBrains Mono">
                  Sol Kule
                </text>

                <circle cx={rightAnchor.x} cy={rightAnchor.y} r="5" fill={rightHook ? '#4CC093' : '#4E5E6E'} />
                <text x={rightAnchor.x + 8} y={rightAnchor.y - 34} textAnchor="middle" fill="#8C9FB1" fontSize="10" fontFamily="JetBrains Mono">
                  Sağ Kule
                </text>

                {/* Titan Nape target marker at top center */}
                <rect
                  x={cx - 18}
                  y="32"
                  width="36"
                  height="16"
                  rx="3"
                  fill={sim.napeCutAllowed ? 'rgba(60, 168, 127, 0.25)' : 'rgba(200, 70, 70, 0.25)'}
                  stroke={sim.napeCutAllowed ? '#4CC093' : '#C84646'}
                  strokeWidth="1.5"
                />
                <text x={cx} y="22" textAnchor="middle" fill="#B5C3D0" fontSize="10" fontFamily="JetBrains Mono">
                  Titan NapeHitbox
                </text>

                {/* Active ImmediateMesh cables */}
                {leftHook && (
                  <line
                    x1={cx - 10}
                    y1={cy}
                    x2={leftAnchor.x}
                    y2={leftAnchor.y}
                    stroke={leftHook && rightHook ? '#4CC093' : '#D2DCE5'}
                    strokeWidth="2.4"
                  />
                )}
                {rightHook && (
                  <line
                    x1={cx + 10}
                    y1={cy}
                    x2={rightAnchor.x}
                    y2={rightAnchor.y}
                    stroke={leftHook && rightHook ? '#4CC093' : '#D2DCE5'}
                    strokeWidth="2.4"
                  />
                )}

                {/* Pull vector arrow (midpoint when dual) */}
                {pullSvg && (
                  <>
                    <line
                      x1={cx}
                      y1={cy}
                      x2={pullSvg.x}
                      y2={pullSvg.y}
                      stroke="#E5B95C"
                      strokeWidth="2"
                      strokeDasharray="6 4"
                    />
                    <circle cx={pullSvg.x} cy={pullSvg.y} r="6" fill="#0D1216" stroke="#E5B95C" strokeWidth="2" />
                    <text
                      x={pullSvg.x}
                      y={pullSvg.y - 12}
                      textAnchor="middle"
                      fill="#E5B95C"
                      fontSize="10"
                      fontFamily="JetBrains Mono"
                    >
                      {sim.pullMode === 'MIDPOINT' ? 'Orta Nokta' : 'Çekiş Hedefi'}
                    </text>
                  </>
                )}

                {/* Player glyph rotated by procedural bank roll */}
                <g transform={`translate(${cx}, ${cy}) rotate(${playerTiltVisual.toFixed(1)})`}>
                  {isBoosting && (
                    <polygon points="-7,14 0,34 7,14" fill="rgba(220, 236, 245, 0.55)" />
                  )}
                  <path d="M0,-14 L12,12 L0,6 L-12,12 Z" fill="#E8EEF3" stroke="#0E1216" strokeWidth="1.5" />
                  {(isSlashing || sim.kasirgaPhase !== 'IDLE') && (
                    <circle
                      cx="0"
                      cy="0"
                      r={22 + sim.kasirgaTorque * 12}
                      fill="none"
                      stroke={sim.overdriveActive ? '#F5C55C' : '#4CC093'}
                      strokeWidth={1.8 + sim.ribbonThickness * 0.8}
                      strokeDasharray="10 6"
                    />
                  )}
                  {sim.helixDensity > 0.15 && (
                    <>
                      <ellipse
                        cx="0"
                        cy="0"
                        rx={28 + sim.helixDensity * 14}
                        ry={13 + sim.helixDensity * 7}
                        transform="rotate(28)"
                        fill="none"
                        stroke="#5AD6F5"
                        strokeOpacity={sim.helixDensity * 0.85}
                        strokeWidth="2"
                      />
                      <ellipse
                        cx="0"
                        cy="0"
                        rx={28 + sim.helixDensity * 14}
                        ry={13 + sim.helixDensity * 7}
                        transform="rotate(-28)"
                        fill="none"
                        stroke="#F5C55C"
                        strokeOpacity={sim.helixDensity * 0.8}
                        strokeWidth="1.8"
                      />
                    </>
                  )}
                  {sim.overdriveActive && (
                    <circle
                      cx="0"
                      cy="0"
                      r="52"
                      fill="none"
                      stroke="#FFE6A8"
                      strokeOpacity="0.55"
                      strokeWidth="1.5"
                      strokeDasharray="4 4"
                    />
                  )}
                </g>
              </svg>
            </div>

            {/* Clean tabular readout strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-3 border-t border-[#222B35]">
              <div>
                <p className="text-[11px] text-[#7D90A3]">Efektif Hız</p>
                <p className="font-mono text-lg font-medium text-[#F0F5F9] tabular-nums" data-testid="sim-speed">
                  {sim.effectiveSpeed.toFixed(1)} <span className="text-xs text-[#7D90A3]">m/s</span>
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#7D90A3]">Kamera FOV</p>
                <p className="font-mono text-lg font-medium text-[#F0F5F9] tabular-nums" data-testid="sim-fov">
                  {sim.fovDeg.toFixed(1)}°
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#7D90A3]">Kasırga Faz / Tork</p>
                <p
                  className={`font-mono text-xs font-semibold tabular-nums mt-1.5 whitespace-nowrap ${
                    sim.overdriveActive
                      ? 'text-[#F5C55C]'
                      : sim.kasirgaPhase !== 'IDLE'
                        ? 'text-[#5AD6F5]'
                        : 'text-[#8C9FB1]'
                  }`}
                  data-testid="sim-kasirga-phase"
                >
                  {KASIRGA_PHASE_LABELS_TR[sim.kasirgaPhase]} · {Math.round(sim.kasirgaTorque * 100)}%
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#7D90A3]">ModelPivot Eğim</p>
                <p className="font-mono text-sm font-medium text-[#F0F5F9] tabular-nums mt-1">
                  {sim.pitchDeg.toFixed(0)}° / {sim.rollDeg.toFixed(0)}°
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#7D90A3]">Çekiş Modu</p>
                <p className="text-xs font-medium text-[#E8EEF3] mt-1.5">{pullModeLabel}</p>
              </div>
            </div>
          </div>

          {/* Interactive controls */}
          <div className="lg:col-span-5 bg-[#141A20] border border-[#242E38] rounded-xl p-6 flex flex-col gap-6">
            <div>
              <h3 className="text-sm font-semibold text-[#F0F5F9] mb-3">Kanca ve Aksiyon Durumu</h3>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setLeftHook((v) => !v)}
                  aria-pressed={leftHook}
                  className={`px-3 py-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    leftHook
                      ? 'bg-[#1B332A] border-[#3CA87F] text-[#E8EEF3]'
                      : 'bg-[#0E1216] border-[#242E38] text-[#8C9FB1] hover:text-[#E8EEF3]'
                  }`}
                >
                  Sol Kanca (Q): {leftHook ? 'Açık' : 'Kapalı'}
                </button>
                <button
                  type="button"
                  onClick={() => setRightHook((v) => !v)}
                  aria-pressed={rightHook}
                  className={`px-3 py-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    rightHook
                      ? 'bg-[#1B332A] border-[#3CA87F] text-[#E8EEF3]'
                      : 'bg-[#0E1216] border-[#242E38] text-[#8C9FB1] hover:text-[#E8EEF3]'
                  }`}
                >
                  Sağ Kanca (E): {rightHook ? 'Açık' : 'Kapalı'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsBoosting((v) => !v)}
                  aria-pressed={isBoosting}
                  className={`px-3 py-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    isBoosting
                      ? 'bg-[#1B332A] border-[#3CA87F] text-[#E8EEF3]'
                      : 'bg-[#0E1216] border-[#242E38] text-[#8C9FB1] hover:text-[#E8EEF3]'
                  }`}
                >
                  Gaz Boost (Shift): {isBoosting ? 'Açık' : 'Kapalı'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsSlashing((v) => !v)}
                  aria-pressed={isSlashing}
                  className={`px-3 py-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    isSlashing
                      ? 'bg-[#1B332A] border-[#3CA87F] text-[#E8EEF3]'
                      : 'bg-[#0E1216] border-[#242E38] text-[#8C9FB1] hover:text-[#E8EEF3]'
                  }`}
                >
                  Spin Slash (F): {isSlashing ? 'Aktif' : 'Kapalı'}
                </button>
              </div>
              <div className="mt-2.5 flex items-center gap-1 p-1 bg-[#0E1216] border border-[#242E38] rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setOnFloor(true);
                    setLeftHook(false);
                    setRightHook(false);
                  }}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    onFloor ? 'bg-[#22303C] text-[#F0F5F9]' : 'text-[#8C9FB1] hover:text-[#E8EEF3]'
                  }`}
                >
                  Yerde (WASD)
                </button>
                <button
                  type="button"
                  onClick={() => setOnFloor(false)}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    !onFloor ? 'bg-[#22303C] text-[#F0F5F9]' : 'text-[#8C9FB1] hover:text-[#E8EEF3]'
                  }`}
                >
                  Havada (Salınım)
                </button>
              </div>
            </div>

            <div className="space-y-4 pt-2 border-t border-[#222B35]">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <label htmlFor="sim-speed-input" className="text-[#B5C3D0]">
                    Temel İleri Hız
                  </label>
                  <span className="font-mono text-[#E8EEF3] tabular-nums">{speed} m/s</span>
                </div>
                <input
                  id="sim-speed-input"
                  type="range"
                  min={0}
                  max={48}
                  step={1}
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="w-full accent-[#3CA87F] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <label htmlFor="sim-lat-input" className="text-[#B5C3D0]">
                    Yanal Hız (Banking Roll)
                  </label>
                  <span className="font-mono text-[#E8EEF3] tabular-nums">{lateralVelocity} m/s</span>
                </div>
                <input
                  id="sim-lat-input"
                  type="range"
                  min={-24}
                  max={24}
                  step={1}
                  value={lateralVelocity}
                  onChange={(e) => setLateralVelocity(Number(e.target.value))}
                  className="w-full accent-[#3CA87F] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <label htmlFor="sim-vert-input" className="text-[#B5C3D0]">
                    Dikey Hız (Pitch Eğimi)
                  </label>
                  <span className="font-mono text-[#E8EEF3] tabular-nums">{verticalVelocity} m/s</span>
                </div>
                <input
                  id="sim-vert-input"
                  type="range"
                  min={-20}
                  max={20}
                  step={1}
                  value={verticalVelocity}
                  onChange={(e) => setVerticalVelocity(Number(e.target.value))}
                  className="w-full accent-[#3CA87F] cursor-pointer"
                />
              </div>

              <div className="pt-3 border-t border-[#222B35] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F0F5F9]">Kasırga Bitirici (Hold Curve)</span>
                  <button
                    type="button"
                    onClick={() => setObstacleCancel((v) => !v)}
                    aria-pressed={obstacleCancel}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                      obstacleCancel
                        ? 'bg-[#461C20] border-[#C84646] text-[#FFD3D3]'
                        : 'bg-[#0E1216] border-[#242E38] text-[#8C9FB1]'
                    }`}
                  >
                    Engel İptal: {obstacleCancel ? 'Açık' : 'Kapalı'}
                  </button>
                </div>

                <button
                  type="button"
                  onPointerDown={() => {
                    setObstacleCancel(false);
                    setHoldingButton(true);
                  }}
                  onPointerUp={() => setHoldingButton(false)}
                  onPointerLeave={() => setHoldingButton(false)}
                  onPointerCancel={() => setHoldingButton(false)}
                  className={`w-full py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    sim.overdriveActive
                      ? 'bg-[#F5C55C] border-[#FFE3A0] text-[#1D1504]'
                      : holdingButton
                        ? 'bg-[#5AD6F5] border-[#96EBFF] text-[#05181F]'
                        : 'bg-[#17212B] border-[#2D3B49] text-[#DCE5EE] hover:bg-[#1E2B38]'
                  }`}
                >
                  {holdingButton
                    ? `Basılı Tutuluyor… (${kasirgaHoldTime.toFixed(2)}s)`
                    : 'Basılı Tut · Kasırga Test Et (F)'}
                </button>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label htmlFor="sim-kasirga-hold" className="text-[#B5C3D0]">
                      Basılı Tutma Süresi (0.0 → 1.8s)
                    </label>
                    <span className="font-mono text-[#E8EEF3] tabular-nums">{kasirgaHoldTime.toFixed(2)} s</span>
                  </div>
                  <input
                    id="sim-kasirga-hold"
                    type="range"
                    min={0}
                    max={1.8}
                    step={0.05}
                    value={kasirgaHoldTime}
                    onChange={(e) => setKasirgaHoldTime(Number(e.target.value))}
                    className="w-full accent-[#5AD6F5] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label htmlFor="sim-gas-pct" className="text-[#B5C3D0]">
                      Gaz Seviyesi (%)
                    </label>
                    <span className="font-mono text-[#E8EEF3] tabular-nums">{gasPct.toFixed(0)}%</span>
                  </div>
                  <input
                    id="sim-gas-pct"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={gasPct}
                    onChange={(e) => setGasPct(Number(e.target.value))}
                    className="w-full accent-[#3CA87F] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
