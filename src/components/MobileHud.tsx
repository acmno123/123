import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Camera,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CarFront,
  Clock,
  Disc3,
  Flame,
  Map as MapIcon,
  Menu,
  Monitor,
  Navigation,
  Pause,
  Play,
  Radio,
  Save,
  Star,
  Sun,
  Sunrise,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { HudSnapshot, MobileInputState, WeatherState } from '../types/game';
import { RadarMinimap } from './RadarMinimap';
import { useWeatherDialogueLine } from '../hooks/useWeatherDialogueLine';

interface MobileHudProps {
  hud: HudSnapshot;
  onInput: (patch: Partial<MobileInputState>) => void;
  onToggleVehicle: () => void;
  onAction: () => void;
  onPause: () => void;
  onOpenMap: () => void;
  onSwitchToDesktop: () => void;
  onSwitchProtagonist: () => void;
  onCycleTime: () => void;
  onToggleMute: () => void;
  onCycleRadio: () => void;
  onOpenActionWheel: () => void;
  onOpenMultiplayer: () => void;
  onUseCamera: () => void;
  onOpenLivePartner: () => void;
  onCycleWeather: () => void;
  onOpenWorkshop: () => void;
  onQuickSave: () => void;
}

const WEATHER_ICON: Record<WeatherState, React.FC<{ className?: string }>> = {
  clear: Sun,
  overcast: Cloud,
  thunderstorm: CloudLightning,
  haze: CloudFog,
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const formatWorldClock = (hourFloat: number): string => {
  const h = Math.floor(hourFloat) % 24;
  const m = Math.floor((hourFloat - Math.floor(hourFloat)) * 60);
  return `${pad2(h)}:${pad2(m)}`;
};

export const MobileHud: React.FC<MobileHudProps> = ({
  hud,
  onInput,
  onToggleVehicle,
  onAction,
  onPause,
  onOpenMap,
  onSwitchToDesktop,
  onSwitchProtagonist,
  onCycleTime,
  onToggleMute,
  onCycleRadio,
  onOpenActionWheel,
  onOpenMultiplayer,
  onUseCamera,
  onOpenLivePartner,
  onCycleWeather,
  onOpenWorkshop,
  onQuickSave,
}) => {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [menuOpen, setMenuOpen] = useState(false);
  const activePointerId = useRef<number | null>(null);
  const isTablet = hud.platform === 'tablet';
  const storyLine = useWeatherDialogueLine(hud.story.activeDialogue, hud.weather);

  // ---- 情境判斷：只有用得到時才顯示的控制項 ----
  const showVehicleButton = hud.inVehicle || !!hud.nearVehiclePrompt;
  const showNitro = hud.inVehicle;
  const showCamera = hud.activeTool === 'camera';
  const showWanted = hud.wantedLevel > 0;

  // 導航目標優先序：任務 > 玩家設定的 GPS > 主線（接近時才顯示）
  const storyDist = Math.hypot(hud.playerX - hud.story.targetX, hud.playerZ - hud.story.targetZ);
  const navTarget = hud.mission.active
    ? { label: hud.mission.title, x: hud.mission.targetX, z: hud.mission.targetZ, tone: 'text-amber-300' }
    : hud.gpsTarget
      ? { label: hud.gpsTarget.name, x: hud.gpsTarget.x, z: hud.gpsTarget.z, tone: 'text-sky-300' }
      : !hud.story.completed && storyDist < 160
        ? { label: `主線 ${hud.story.chapter}`, x: hud.story.targetX, z: hud.story.targetZ, tone: 'text-rose-300' }
        : null;
  const navDistance = navTarget
    ? Math.round(Math.hypot(hud.playerX - navTarget.x, hud.playerZ - navTarget.z))
    : 0;

  const WeatherIcon = WEATHER_ICON[hud.weather] ?? Sun;

  // 時間與天氣標籤平常隱藏，天氣變化時顯示 6 秒，或打開選單時顯示
  const [clockFlash, setClockFlash] = useState(false);
  const weatherSeen = useRef<WeatherState | null>(null);
  useEffect(() => {
    if (weatherSeen.current === null) {
      weatherSeen.current = hud.weather;
      return;
    }
    if (weatherSeen.current === hud.weather) return;
    weatherSeen.current = hud.weather;
    setClockFlash(true);
    const timer = window.setTimeout(() => setClockFlash(false), 6000);
    return () => window.clearTimeout(timer);
  }, [hud.weather]);

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.38;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnobOffset({ x: dx, y: dy });
    onInput({
      steerX: dx / maxR,
      moveY: -dy / maxR,
    });
  };

  const resetStick = () => {
    activePointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onInput({ steerX: 0, moveY: 0 });
  };

  const runAndClose = (fn: () => void) => () => {
    setMenuOpen(false);
    fn();
  };

  const menuItems: Array<{
    key: string;
    label: string;
    icon: React.FC<{ className?: string }>;
    tone: string;
    onClick: () => void;
  }> = [
    { key: 'save', label: '保存進度', icon: Save, tone: 'text-emerald-300', onClick: runAndClose(onQuickSave) },
    { key: 'workshop', label: '車輛改裝', icon: Wrench, tone: 'text-amber-300', onClick: runAndClose(onOpenWorkshop) },
    { key: 'tools', label: '工具輪', icon: Briefcase, tone: 'text-rose-300', onClick: runAndClose(onOpenActionWheel) },
    { key: 'radio', label: '電台', icon: Disc3, tone: 'text-amber-300', onClick: runAndClose(onCycleRadio) },
    { key: 'live', label: '小嵐無線電', icon: Radio, tone: 'text-sky-300', onClick: runAndClose(onOpenLivePartner) },
    {
      key: 'mp',
      label: hud.mpConnected ? `連線 (${hud.mpPlayers.length + 1})` : '單人 / 建房',
      icon: hud.mpConnected ? Wifi : WifiOff,
      tone: hud.mpConnected ? 'text-emerald-300' : 'text-amber-300',
      onClick: runAndClose(onOpenMultiplayer),
    },
    {
      key: 'switch',
      label: hud.protagonist === 'ahhai' ? '切換小嵐' : '切換阿海',
      icon: Users,
      tone: 'text-rose-200',
      onClick: runAndClose(onSwitchProtagonist),
    },
    { key: 'time', label: '切換時段', icon: Sunrise, tone: 'text-amber-400', onClick: runAndClose(onCycleTime) },
    { key: 'weather', label: '切換天氣', icon: CloudRain, tone: 'text-sky-300', onClick: runAndClose(onCycleWeather) },
    {
      key: 'mute',
      label: hud.isMuted ? '取消靜音' : '靜音',
      icon: hud.isMuted ? VolumeX : Volume2,
      tone: 'text-slate-200',
      onClick: runAndClose(onToggleMute),
    },
    { key: 'map', label: '大地圖', icon: MapIcon, tone: 'text-emerald-300', onClick: runAndClose(onOpenMap) },
    { key: 'desktop', label: '電腦版', icon: Monitor, tone: 'text-sky-400', onClick: runAndClose(onSwitchToDesktop) },
  ];

  const minimapSize = isTablet ? 112 : 88;
  const stickSize = isTablet ? 'w-28 h-28' : 'w-24 h-24';
  const throttleSize = isTablet ? 'w-20 h-24' : 'w-16 h-20';
  const brakeSize = isTablet ? 'w-16 h-20' : 'w-14 h-16';

  const radarNavTarget = hud.mission.active
    ? { x: hud.mission.targetX, z: hud.mission.targetZ, color: '#facc15', label: hud.mission.title }
    : hud.gpsTarget
      ? { x: hud.gpsTarget.x, z: hud.gpsTarget.z, color: '#38bdf8', label: hud.gpsTarget.name }
      : !hud.story.completed
        ? { x: hud.story.targetX, z: hud.story.targetZ, color: '#f43f5e', label: hud.story.chapterTitle }
        : null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {hud.hitFlash > 0 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30 pointer-events-none"
          style={{
            background: `radial-gradient(circle at center, transparent 46%, rgba(185, 28, 28, ${Math.min(
              0.7,
              hud.hitFlash * 0.65
            )}) 100%)`,
          }}
        />
      )}
      {/* ---------- 左上：小地圖 + 一行狀態 + 情境導航 ---------- */}
      <div className="absolute top-2 left-2 sm:top-3 sm:left-3 flex flex-col items-start gap-1.5">
        <RadarMinimap
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          playerYaw={hud.playerYaw}
          camYaw={hud.camYaw}
          blips={hud.blips}
          size={minimapSize}
          health={hud.health}
          armor={hud.armor}
          navTarget={radarNavTarget}
          onOpenMap={onOpenMap}
        />

        {(clockFlash || menuOpen) && (
          <div className="flex items-center gap-1.5 bg-[#0b111c]/85 border border-white/10 rounded-md px-2 py-0.5 text-[10px] font-mono-num text-slate-100">
            <Clock className="w-3 h-3 text-amber-300" />
            <span>{formatWorldClock(hud.worldHour)}</span>
            <span className="w-px h-3 bg-white/15" />
            <WeatherIcon className="w-3 h-3 text-sky-300" />
            <span className="whitespace-nowrap">{hud.weatherLabel}</span>
            <span className="text-amber-300">· 抓地 {Math.round(hud.tireGrip * 100)}%</span>
          </div>
        )}

        {/* 導航與任務合併成一行：任務進行中會直接顯示剩餘時間 */}
        {navTarget && (
          <div
            className={`flex items-center gap-1.5 bg-[#0b111c]/85 border border-white/10 rounded-md px-2 py-0.5 text-[10px] max-w-[60vw] ${navTarget.tone}`}
          >
            <Navigation className="w-3 h-3 shrink-0" />
            <span className="truncate">{navTarget.label}</span>
            <span className="font-mono-num text-white shrink-0">{navDistance}m</span>
            {hud.mission.active && (
              <span className="font-mono-num text-amber-200 shrink-0">
                {Math.max(0, Math.ceil(hud.mission.timeLeft))}s
              </span>
            )}
          </div>
        )}
      </div>

      {/* ---------- 右上：現金／通緝（有才顯示）+ 選單 + 暫停 ---------- */}
      <div className="absolute top-2 right-2 sm:top-3 sm:right-3 flex items-center gap-1.5 pointer-events-auto">
        {showWanted && (
          <div className="flex items-center gap-0.5 bg-[#0b111c]/85 border border-amber-400/30 rounded-md px-1.5 h-8">
            {[1, 2, 3, 4, 5].map((s) => (
              <Star
                key={s}
                className={`w-3 h-3 ${s <= hud.wantedLevel ? 'fill-amber-400 text-amber-400' : 'text-slate-600'}`}
              />
            ))}
          </div>
        )}
        <div className="h-8 flex items-center gap-1.5 bg-[#0b111c]/85 border border-white/10 rounded-md px-2">
          <span className="text-xs font-bold text-emerald-400 font-mono-num">${hud.cash.toLocaleString()}</span>
          {hud.inVehicle && (
            <span className="text-xs font-bold text-white font-mono-num border-l border-white/15 pl-1.5">
              {hud.speedKmh}
              <span className="text-[9px] text-slate-400 ml-0.5">km/h</span>
            </span>
          )}
        </div>
        <button
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={menuOpen ? '關閉選單' : '開啟選單'}
          aria-expanded={menuOpen}
          className="h-8 w-8 rounded-md bg-[#0b111c]/90 border border-white/15 text-white flex items-center justify-center active:scale-95"
        >
          {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
        <button
          onClick={onPause}
          aria-label="暫停"
          className="h-8 w-8 rounded-md bg-[#0b111c]/90 border border-white/15 text-white flex items-center justify-center active:scale-95"
        >
          <Pause className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* ---------- 選單面板（點背景關閉） ---------- */}
      {menuOpen && (
        <>
          <div className="fixed inset-0 z-20 bg-black/35 pointer-events-auto" onClick={() => setMenuOpen(false)} />
          <div className="absolute top-12 right-2 sm:right-3 z-30 w-[min(92vw,300px)] pointer-events-auto bg-[#0b111c]/96 border border-white/12 rounded-xl p-2.5 shadow-2xl">
            <div className="grid grid-cols-3 gap-1.5">
              {menuItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    onClick={item.onClick}
                    className="h-14 rounded-lg bg-white/5 border border-white/10 flex flex-col items-center justify-center gap-1 active:scale-95"
                  >
                    <Icon className={`w-4 h-4 ${item.tone}`} />
                    <span className="text-[10px] text-slate-100 leading-none">{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400 font-mono-num px-1">
              <span>{hud.fps} FPS</span>
              <span>畫質 {Math.round(hud.renderScale * 100)}%</span>
              <span>{hud.protagonist === 'ahhai' ? '阿海' : '小嵐'}</span>
            </div>
          </div>
        </>
      )}

      {/* ---------- 中央：提示、對話、互動按鈕（有才顯示） ---------- */}
      <div className="absolute inset-x-0 top-1/3 flex flex-col items-center gap-2 pointer-events-none px-6">
        {hud.toastMessage && (
          <div className="bg-[#0b111c]/92 border border-amber-400/40 text-white text-xs font-medium px-3 py-1.5 rounded-lg max-w-xs text-center">
            {hud.toastMessage}
          </div>
        )}
        {hud.story.activeDialogue && (
          <div className="bg-[#090e18]/94 border border-white/15 text-white px-3 py-1.5 rounded-xl max-w-sm text-center shadow-xl">
            <div className="flex items-center justify-center gap-1 text-[10px] font-bold">
              <Radio className="w-3 h-3" style={{ color: hud.story.activeDialogue.accentColor }} />
              <span style={{ color: hud.story.activeDialogue.accentColor }}>{hud.story.activeDialogue.speaker}</span>
            </div>
            <div className="text-[11px] text-slate-100 mt-0.5">「{storyLine}」</div>
          </div>
        )}
        {hud.nearActionPrompt && (
          <button
            onClick={onAction}
            className="pointer-events-auto h-10 px-4 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs shadow-lg active:scale-95 flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{hud.nearActionPrompt}</span>
          </button>
        )}
      </div>

      {/* ---------- 底部：搖桿（左）+ 操作鍵（右，按情境出現） ---------- */}
      <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4 flex items-end justify-between gap-3">
        <div
          ref={stickRef}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            activePointerId.current = e.pointerId;
            updateStick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (activePointerId.current === e.pointerId) {
              updateStick(e.clientX, e.clientY);
            }
          }}
          onPointerUp={(e) => {
            if (activePointerId.current === e.pointerId) {
              resetStick();
            }
          }}
          onPointerCancel={resetStick}
          className={`pointer-events-auto relative rounded-full bg-[#0b111c]/70 border-2 border-white/20 flex items-center justify-center touch-none ${stickSize}`}
        >
          <div className="absolute inset-3 rounded-full border border-white/10" />
          <div
            className="w-11 h-11 rounded-full bg-amber-400/90 border-2 border-white shadow-lg flex items-center justify-center text-[10px] font-bold text-slate-950"
            style={{ transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)` }}
          >
            轉向
          </div>
        </div>

        {hud.inVehicle ? (
          <div className="pointer-events-auto flex items-end gap-2">
            <div className="flex flex-col items-end gap-1.5">
              {showCamera && (
                <button
                  onClick={onUseCamera}
                  className="h-9 px-3 rounded-lg bg-gradient-to-b from-sky-300 to-sky-500 text-slate-950 text-[11px] font-black flex items-center gap-1 shadow-[0_0_14px_rgba(56,189,248,0.45)] active:scale-95"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>拍照 +$350</span>
                </button>
              )}
              <button
                onClick={onToggleVehicle}
                className="h-9 px-3 rounded-lg bg-[#0b111c]/90 border border-sky-400/50 text-sky-200 text-[11px] font-bold flex items-center gap-1 active:scale-95"
              >
                <CarFront className="w-3.5 h-3.5" />
                <span>{hud.vehicleKind === 'boat' ? '登岸' : '下車'}</span>
              </button>
              {showNitro && (
                <button
                  onPointerDown={() => onInput({ nitro: true })}
                  onPointerUp={() => onInput({ nitro: false })}
                  onPointerLeave={() => onInput({ nitro: false })}
                  onPointerCancel={() => onInput({ nitro: false })}
                  className="h-9 px-3 rounded-lg bg-gradient-to-b from-sky-300 to-sky-600 text-slate-950 text-[11px] font-black flex items-center gap-1 shadow-[0_0_14px_rgba(56,189,248,0.5)] active:scale-95 touch-none"
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>氮氣 {hud.nitro}%</span>
                </button>
              )}
            </div>

            <button
              onPointerDown={() => onInput({ brake: true, handbrake: true })}
              onPointerUp={() => onInput({ brake: false, handbrake: false })}
              onPointerLeave={() => onInput({ brake: false, handbrake: false })}
              onPointerCancel={() => onInput({ brake: false, handbrake: false })}
              className={`${brakeSize} rounded-xl bg-gradient-to-b from-rose-500 to-rose-700 border-2 border-rose-200/50 text-white font-bold text-xs flex flex-col items-center justify-center shadow-[0_0_14px_rgba(244,63,94,0.35)] active:scale-95 touch-none`}
            >
              <span>煞車</span>
              <span className="text-[9px] text-rose-100">倒車</span>
            </button>

            <button
              onPointerDown={() => onInput({ throttle: true })}
              onPointerUp={() => onInput({ throttle: false })}
              onPointerLeave={() => onInput({ throttle: false })}
              onPointerCancel={() => onInput({ throttle: false })}
              className={`${throttleSize} rounded-xl bg-gradient-to-b from-emerald-300 to-emerald-600 border-2 border-emerald-100/70 text-slate-950 font-black text-sm flex flex-col items-center justify-center shadow-[0_0_18px_rgba(16,185,129,0.45)] active:scale-95 touch-none`}
            >
              <span>油門</span>
              <span className="text-[10px] font-bold">前進</span>
            </button>
          </div>
        ) : (
          <div className="pointer-events-auto flex items-end gap-2">
            <div className="flex flex-col items-end gap-1.5">
              {showCamera && (
                <button
                  onClick={onUseCamera}
                  className="h-9 px-3 rounded-lg bg-gradient-to-b from-sky-300 to-sky-500 text-slate-950 text-[11px] font-black flex items-center gap-1 shadow-[0_0_14px_rgba(56,189,248,0.45)] active:scale-95"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>拍照 +$350</span>
                </button>
              )}
              {showVehicleButton && (
                <button
                  onClick={onToggleVehicle}
                  className="h-9 px-3 rounded-lg bg-[#0b111c]/90 border border-sky-400/50 text-sky-200 text-[11px] font-bold flex items-center gap-1 active:scale-95"
                >
                  <CarFront className="w-3.5 h-3.5" />
                  <span>{hud.nearVehiclePrompt?.includes('已上鎖') ? '偷車' : '上車'}</span>
                </button>
              )}
            </div>

            {/* 步行時：衝刺與跳躍（車內才有油門與煞車） */}
            <button
              onPointerDown={() => onInput({ nitro: true })}
              onPointerUp={() => onInput({ nitro: false })}
              onPointerLeave={() => onInput({ nitro: false })}
              onPointerCancel={() => onInput({ nitro: false })}
              className={`${brakeSize} rounded-2xl bg-gradient-to-b from-amber-300 to-amber-600 border-2 border-amber-100/60 text-slate-950 font-black text-xs flex flex-col items-center justify-center shadow-[0_0_14px_rgba(251,191,36,0.4)] active:scale-95 touch-none`}
            >
              <span>衝刺</span>
            </button>

            <button
              onPointerDown={() => onInput({ jump: true })}
              onPointerUp={() => onInput({ jump: false })}
              onPointerLeave={() => onInput({ jump: false })}
              onPointerCancel={() => onInput({ jump: false })}
              className={`${throttleSize} rounded-2xl bg-gradient-to-b from-sky-300 to-sky-600 border-2 border-sky-100/70 text-slate-950 font-black text-sm flex flex-col items-center justify-center shadow-[0_0_18px_rgba(56,189,248,0.5)] active:scale-95 touch-none`}
            >
              <span>跳躍</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
