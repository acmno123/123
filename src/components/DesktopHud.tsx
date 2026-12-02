import React, { useState } from 'react';
import { useWeatherDialogueLine } from '../hooks/useWeatherDialogueLine';
import {
  Briefcase,
  Camera,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudFog,
  CloudLightning,
  Disc3,
  Flashlight,
  Map as MapIcon,
  Pause,
  Radio,
  Save,
  Smartphone,
  Sparkles,
  Star,
  Sun,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { HudSnapshot, WeatherState } from '../types/game';
import { RadarMinimap } from './RadarMinimap';

const WEATHER_ICON: Record<WeatherState, React.FC<{ className?: string }>> = {
  clear: Sun,
  overcast: Cloud,
  thunderstorm: CloudLightning,
  haze: CloudFog,
};

interface DesktopHudProps {
  hud: HudSnapshot;
  onPause: () => void;
  onOpenMap: () => void;
  onSwitchToTablet: () => void;
  onSwitchProtagonist: () => void;
  onCycleTime: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onCycleRadio: () => void;
  onOpenActionWheel: () => void;
  onOpenMultiplayer: () => void;
  onToggleBloom: () => void;
  onUseCamera: () => void;
  onOpenLivePartner: () => void;
  onOpenWorkshop: () => void;
  onCycleWeather: () => void;
  onQuickSave: () => void;
}

export const DesktopHud: React.FC<DesktopHudProps> = ({
  hud,
  onPause,
  onOpenMap,
  onSwitchToTablet,
  onSwitchProtagonist,
  onCycleTime,
  onCycleCamera,
  onToggleMute,
  onCycleRadio,
  onOpenActionWheel,
  onOpenMultiplayer,
  onToggleBloom,
  onUseCamera,
  onOpenLivePartner,
  onOpenWorkshop,
  onCycleWeather,
  onQuickSave,
}) => {
  // 操作鍵預設收起，需要時再展開
  const [dockCollapsed, setDockCollapsed] = useState(true);
  // 右上角快捷按鈕預設收起，只留下快捷鍵切換
  const [quickOpen, setQuickOpen] = useState(false);
  const storyLine = useWeatherDialogueLine(hud.story.activeDialogue, hud.weather);
  const WeatherIcon = WEATHER_ICON[hud.weather] ?? Sun;

  const toolLabelMap = {
    unarmed: '徒手',
    flashlight: '強光手電筒',
    camera: '海岸相機',
    lockpick_kit: '萬能撬鎖組',
    oyster_meal: '鮮蚵便當',
  } as const;

  const navTarget = hud.mission.active
    ? { x: hud.mission.targetX, z: hud.mission.targetZ, color: '#facc15', label: hud.mission.title }
    : hud.gpsTarget
      ? { x: hud.gpsTarget.x, z: hud.gpsTarget.z, color: '#38bdf8', label: hud.gpsTarget.name }
      : !hud.story.completed
        ? { x: hud.story.targetX, z: hud.story.targetZ, color: '#f43f5e', label: hud.story.chapterTitle }
        : null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-5">
      {hud.hitFlash > 0 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30 pointer-events-none"
          style={{
            background: `radial-gradient(circle at center, transparent 48%, rgba(185, 28, 28, ${Math.min(
              0.68,
              hud.hitFlash * 0.65
            )}) 100%)`,
          }}
        />
      )}
      {/* Top Row: District + Story/Mission Tracker (Left) + Wanted/Cash/Controls (Right) */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: District, Storyline & Side Mission Status */}
        <div className="flex flex-col gap-2.5 max-w-sm">
          <div className="bg-[#080d16]/94 border border-white/14 shadow-xl px-4 py-2.5 rounded-xl">
            <div className="flex items-center justify-between gap-3">
              <div className="text-[11px] text-amber-400 font-bold tracking-wider">
                1:1 真實比例 · 布袋 ↔ 北門
              </div>
              <span className="text-[11px] font-bold text-rose-300">
                {hud.protagonistName}
              </span>
            </div>
            <div className="text-lg font-black text-white tracking-tight mt-0.5">
              {hud.district}
            </div>
            <div className="text-xs text-slate-300 mt-1 flex items-center gap-2 flex-wrap font-mono-num">
              {hud.packagesFound > 0 && (
                <>
                  <span>鮮蚵包裹 {hud.packagesFound}/{hud.packagesTotal}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              {(hud.saltBags > 0 || hud.saltDryingActive) && (
                <>
                  <span className="text-amber-200">海鹽 {hud.saltBags} 包</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              {(hud.salvageFound > 0 || hud.vehicleKind === 'boat') && (
                <>
                  <span className="text-sky-300">打撈 {hud.salvageFound}/{hud.salvageTotal}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              {hud.speedTrapsCleared > 0 && (
                <>
                  <span className="text-amber-300">測速門 {hud.speedTrapsCleared}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="text-sky-300">裝備：{toolLabelMap[hud.activeTool]}</span>
            </div>
            {hud.gpsTarget && (
              <div className="text-[11px] text-sky-400 mt-0.5 truncate">
                導航目標：{hud.gpsTarget.name}
              </div>
            )}
          </div>

          {hud.saltDryingActive && (
            <div className="bg-[#0e1b29]/95 border border-sky-400/50 px-4 py-2 rounded-lg">
              <div className="flex items-center justify-between gap-3 text-xs font-bold">
                <span className="text-sky-300">鹽田日曬結晶中 (+5 包)</span>
                <span className="text-white font-mono-num">{hud.saltDryingSecondsLeft}s</span>
              </div>
              <div className="mt-1.5 h-1.5 bg-slate-800 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-amber-300 transition-[width] duration-150"
                  style={{ width: `${Math.round(hud.saltDryingProgress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Active Main Story Objective (Coral/Rose Beacon) */}
          <div className="bg-[#121826]/94 border border-rose-500/45 px-4 py-2.5 rounded-lg">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-black text-rose-400 tracking-wide">
                主線劇情 {hud.story.chapter}/{hud.story.totalChapters} · {hud.story.chapterTitle}
              </span>
            </div>
            <p className="text-xs text-slate-200 mt-1 leading-relaxed">{hud.story.objective}</p>
          </div>

          {hud.mission.active && (
            <div className="bg-[#121826]/95 border border-amber-400/50 px-4 py-2.5 rounded-lg">
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs font-bold text-amber-400">支線：{hud.mission.title}</span>
                <span className="text-xs font-bold text-white font-mono-num">
                  {Math.max(0, Math.ceil(hud.mission.timeLeft))}s
                </span>
              </div>
              <p className="text-xs text-slate-200 mt-1 leading-relaxed">{hud.mission.objective}</p>
            </div>
          )}
        </div>

        {/* Top-Right: GTA Wanted Stars, Cash, and Quick Actions */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-[#0b111c]/90 border border-white/12 px-3 py-1.5 rounded-lg">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star
                  key={s}
                  className={`w-4 h-4 ${
                    s <= hud.wantedLevel
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-slate-600'
                  }`}
                />
              ))}
            </div>

            <div className="pointer-events-auto flex items-center justify-end gap-1.5 flex-wrap">
              <button
                data-save-btn="true"
                onClick={onQuickSave}
                title="立即保存目前遊戲進度 (F5)"
                className="h-9 px-3 rounded-lg bg-[#080d16]/94 hover:bg-slate-800 border border-emerald-400/45 text-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5 text-emerald-400" />
                <span>{hud.cloudSyncing ? '同步中...' : '存檔 (F5)'}</span>
              </button>

              <button
                data-workshop-btn="true"
                onClick={onOpenWorkshop}
                title="開啟車輛改裝工作坊：烤漆、輪框、加速與極速調校 (B)"
                className="h-9 px-3 rounded-lg bg-[#080d16]/94 hover:bg-slate-800 border border-amber-400/45 text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Wrench className="w-3.5 h-3.5 text-amber-400" />
                <span>改裝廠 (B)</span>
              </button>

              <button
                data-weather-btn="true"
                onClick={onCycleWeather}
                title="切換動態天氣：晴朗 / 多雲時陰 / 雷陣雨 / 霧霾 (Y)"
                className={`h-9 px-3 rounded-lg bg-[#080d16]/94 hover:bg-slate-800 border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  hud.weather === 'thunderstorm'
                    ? 'border-sky-400/60 text-sky-200'
                    : hud.weather === 'haze'
                      ? 'border-amber-300/45 text-amber-100'
                      : 'border-white/15 text-slate-200'
                }`}
              >
                <WeatherIcon className="w-3.5 h-3.5 text-sky-400" />
                <span>{hud.weatherLabel}</span>
                <span className="text-[10px] font-mono-num text-slate-400 border-l border-white/15 pl-1.5">
                  抓地 {Math.round(hud.tireGrip * 100)}%
                </span>
              </button>

              <button
                data-mp-btn="true"
                onClick={onOpenMultiplayer}
                title="開啟單人/多人連線大廳與房間設定 (L)"
                className={`h-9 px-3 rounded-lg bg-[#080d16]/94 hover:bg-slate-800 border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  hud.mpConnected
                    ? 'border-emerald-400/55 text-emerald-200'
                    : 'border-white/15 text-slate-200'
                }`}
              >
                {hud.mpConnected ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                )}
                <span>{hud.mpConnected ? `房間 ${hud.mpRoom} (${hud.mpPlayers.length + 1})` : '單人 · 連線 (L)'}</span>
              </button>

              <button
                onClick={() => setQuickOpen((v) => !v)}
                title="展開／收起快捷按鈕"
                className="h-9 px-2.5 rounded-lg bg-[#080d16]/94 hover:bg-slate-800 border border-white/15 text-slate-200 text-xs flex items-center gap-1 cursor-pointer transition-colors"
              >
                {quickOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                <span>快捷</span>
              </button>
              {quickOpen && (
            <div className="flex items-center gap-1.5 flex-wrap justify-end max-w-[680px]">
              <button
                onClick={onOpenMultiplayer}
                title="開啟線上多人連線大廳與聊天室 (L)"
                className={`h-9 px-3 rounded-lg bg-[#080d16]/94 hover:bg-slate-800 border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  hud.mpConnected
                    ? 'border-emerald-400/50 text-emerald-200'
                    : 'border-amber-400/40 text-amber-200'
                }`}
              >
                {hud.mpConnected ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                )}
                <span>{hud.mpConnected ? `多人 (${hud.mpPlayers.length + 1})` : '創建/加入房間'}</span>
              </button>

              <button
                onClick={onOpenActionWheel}
                title="開啟 GTA6 隨身工具輪 & 電台 (Tab / Q)"
                className="h-9 px-3 rounded-lg bg-[#0b111c]/92 hover:bg-slate-800 border border-rose-400/45 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Briefcase className="w-3.5 h-3.5 text-rose-400" />
                <span>工具輪</span>
              </button>

              {hud.activeTool === 'camera' && (
                <button
                  onClick={onUseCamera}
                  title="海岸相機拍照打卡 +$350 (E)"
                  className="h-9 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>打卡 +$350</span>
                </button>
              )}

              <button
                onClick={onCycleRadio}
                title="切換 GTA6 車載電台頻道 (R)"
                className={`h-9 px-3 rounded-lg bg-[#0b111c]/92 hover:bg-slate-800 border text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  hud.radioStation !== 'off' && hud.bgmEnabled
                    ? 'border-amber-400/45 text-amber-200'
                    : 'border-white/12 text-slate-400'
                }`}
              >
                <Disc3 className="w-3.5 h-3.5 text-amber-400" />
                <span className="max-w-[130px] truncate">{hud.radioLabel}</span>
              </button>

              <button
                onClick={onOpenLivePartner}
                title="小嵐加密無線電語音通話"
                className="h-9 px-3 rounded-lg bg-[#0b111c]/92 hover:bg-slate-800 border border-sky-400/45 text-sky-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Radio className="w-3.5 h-3.5 text-sky-400" />
                <span>小嵐無線電</span>
              </button>

              <button
                onClick={onSwitchProtagonist}
                title="高空俯衝切換主角 阿海 ↔ 小嵐 (V)"
                className="h-9 px-3 rounded-lg bg-[#0b111c]/92 hover:bg-slate-800 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5 text-rose-400" />
                <span>{hud.protagonist === 'ahhai' ? '切小嵐 (V)' : '切阿海 (V)'}</span>
              </button>

              <button
                onClick={onOpenMap}
                title="布袋全區地圖與實景探索 (M)"
                className="h-9 px-3 rounded-lg bg-[#0b111c]/92 hover:bg-slate-800 border border-white/12 text-slate-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <MapIcon className="w-3.5 h-3.5 text-amber-400" />
                <span>地圖</span>
              </button>

              <button
                onClick={onToggleBloom}
                title="切換 Bloom 電影光暈（關閉可鎖定最高 60FPS）"
                className={`h-9 px-2.5 rounded-lg bg-[#0b111c]/92 hover:bg-slate-800 border text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                  hud.bloomEnabled
                    ? 'border-amber-400/50 text-amber-200'
                    : 'border-emerald-400/40 text-emerald-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{hud.bloomEnabled ? '光暈開' : '60FPS直連'}</span>
              </button>

              <button
                onClick={onCycleTime}
                title="切換時段 (T)"
                className="h-9 px-2.5 rounded-lg bg-[#0b111c]/92 hover:bg-slate-800 border border-white/12 text-slate-200 text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  {`${String(Math.floor(hud.worldHour)).padStart(2, '0')}:${String(
                    Math.floor((hud.worldHour % 1) * 60)
                  ).padStart(2, '0')}`}{' '}
                  · {hud.weatherLabel}
                </span>
              </button>

              <button
                onClick={onCycleCamera}
                title="切換視角 (C)"
                className="h-9 px-2.5 rounded-lg bg-[#0b111c]/92 hover:bg-slate-800 border border-white/12 text-slate-200 text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5 text-sky-400" />
                <span>視角</span>
              </button>

              <button
                onClick={onToggleMute}
                title="靜音切換 (N)"
                className="h-9 w-9 rounded-lg bg-[#0b111c]/92 hover:bg-slate-800 border border-white/12 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
              >
                {hud.isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                onClick={onSwitchToTablet}
                title="切換為平板/手機觸控版"
                className="h-9 w-9 rounded-lg bg-[#0b111c]/92 hover:bg-slate-800 border border-white/12 text-emerald-400 flex items-center justify-center cursor-pointer transition-colors"
              >
                <Smartphone className="w-4 h-4" />
              </button>

              <button
                onClick={onPause}
                title="暫停選單 (Esc)"
                className="h-9 w-9 rounded-lg bg-[#0b111c]/92 hover:bg-slate-800 border border-white/12 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
              )}
            </div>
          </div>

          <div className="bg-[#080d16]/94 border border-white/14 shadow-xl px-4 py-1.5 rounded-xl text-right flex items-center gap-3">
            {hud.flashlightOn && (
              <span className="text-xs font-bold text-amber-300 flex items-center gap-1">
                <Flashlight className="w-3.5 h-3.5" />
                <span>手電筒照明中</span>
              </span>
            )}
            <div>
              <div className="text-2xl font-bold text-emerald-400 font-display font-mono-num tracking-wider">
                ${hud.cash.toLocaleString()}
              </div>
              <div className="text-[10px] text-slate-300 font-mono-num">
                海鹽 {hud.saltBags} 包 (每 5 包賣 $200)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Center-Top Floating Toast / Proximity Prompts */}
      <div className="fixed top-24 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-none">
        {hud.skyZoomActive && (
          <div className="bg-[#090e18]/95 border border-rose-400/60 text-rose-200 text-xs font-black tracking-widest uppercase px-4 py-1.5 rounded-lg shadow-lg">
            雲端衛星角色切換中 · {hud.protagonistName}
          </div>
        )}
        {hud.toastMessage && (
          <div className="bg-[#0b111c]/95 border border-amber-400/40 text-slate-100 text-sm font-medium px-5 py-2 rounded-lg shadow-lg">
            {hud.toastMessage}
          </div>
        )}
        {(hud.nearVehiclePrompt || hud.nearActionPrompt) && (
          <div className="bg-sky-950/95 border border-sky-400/60 text-sky-100 text-sm font-bold px-5 py-2 rounded-lg shadow-lg">
            {hud.nearActionPrompt || hud.nearVehiclePrompt}
          </div>
        )}
      </div>

      {/* GTA 6 Radio / Story Dialogue Banner above controls */}
      {hud.story.activeDialogue && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 max-w-xl w-[92%] bg-[#090e18]/95 border border-white/18 rounded-xl px-5 py-3 shadow-2xl pointer-events-none">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Radio className="w-3.5 h-3.5" style={{ color: hud.story.activeDialogue.accentColor }} />
            <span style={{ color: hud.story.activeDialogue.accentColor }}>
              {hud.story.activeDialogue.speaker}
            </span>
            <span className="text-slate-400 font-normal">· {hud.story.activeDialogue.role}</span>
          </div>
          <p className="text-sm text-white mt-1 leading-relaxed">
            「{storyLine}」
          </p>
        </div>
      )}

      {/* Bottom Row: Radar Minimap (Left) + Collapsible Controls Dock (Center) + Speedometer (Right) */}
      <div className="flex items-end justify-between gap-4">
        <RadarMinimap
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          playerYaw={hud.playerYaw}
          camYaw={hud.camYaw}
          blips={hud.blips}
          size={156}
          health={hud.health}
          armor={hud.armor}
          navTarget={navTarget}
          onOpenMap={onOpenMap}
        />

        {/* Bottom-Center: Collapsible Desktop Keyboard Guide */}
        <div className="pointer-events-auto flex flex-col items-center">
          <button
            onClick={() => setDockCollapsed((v) => !v)}
            className="px-3 py-1 bg-[#0b111c]/90 border border-b-0 border-white/12 rounded-t-md text-[11px] text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{dockCollapsed ? '顯示操作鍵' : '隱藏操作鍵'}</span>
          </button>
          {!dockCollapsed && (
            <div className="bg-[#0b111c]/92 border border-white/12 px-4 py-2 rounded-lg text-xs text-slate-200 flex items-center gap-2.5 whitespace-nowrap">
              <span><strong className="text-amber-400">WASD</strong> 移動</span>
              <span aria-hidden="true">·</span>
              <span><strong className="text-amber-400">F</strong> 上車/偷車</span>
              <span aria-hidden="true">·</span>
              <span><strong className="text-amber-300">B</strong> 改裝廠</span>
              <span aria-hidden="true">·</span>
              <span><strong className="text-sky-300">Y</strong> 換天氣</span>
              <span aria-hidden="true">·</span>
              <span><strong className="text-rose-400">V</strong> 切主角</span>
              <span aria-hidden="true">·</span>
              <span><strong className="text-rose-400">Tab</strong> 工具輪</span>
              <span aria-hidden="true">·</span>
              <span><strong className="text-sky-400">R</strong> 電台</span>
              <span aria-hidden="true">·</span>
              <span><strong className="text-emerald-400">L</strong> 多人</span>
              <span aria-hidden="true">·</span>
              <span><strong className="text-amber-400">E</strong> 互動/拍照</span>
              <span aria-hidden="true">·</span>
              <span><strong className="text-amber-400">M</strong> 地圖</span>
              <span aria-hidden="true">·</span>
              <span><strong className="text-emerald-400">F5</strong> 存檔</span>
            </div>
          )}
        </div>

        {/* Bottom-Right: GTA Digital Speedometer & Nitro（只在開車或靠近車輛時顯示） */}
        {(hud.inVehicle || hud.nearVehiclePrompt) && (
        <div className="bg-[#0b111c]/92 border border-white/12 px-5 py-3 rounded-lg min-w-[190px] text-right">
          <div className="text-xs text-slate-400 font-medium truncate">
            {hud.vehicleName}
          </div>
          {hud.inVehicle ? (
            <>
              <div className="flex items-baseline justify-end gap-1.5 mt-0.5">
                <span className="text-4xl font-bold text-white font-display font-mono-num">
                  {hud.speedKmh}
                </span>
                <span className="text-xs font-bold text-amber-400">KM/H</span>
              </div>
              <div className="mt-2 h-1.5 bg-slate-800 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-[width] duration-100"
                  style={{ width: `${hud.nitro}%` }}
                />
              </div>
              {hud.vehicleKind === 'boat' && (
                <div className="mt-1 text-[10px] text-sky-300 font-bold">
                  靠岸邊或碼頭按 F 登陸 · 追尋海上浮標寶箱
                </div>
              )}
            </>
          ) : (
            <div className="text-sm text-sky-300 font-medium mt-1">
              靠近車輛按 F 上車或撬鎖偷車
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
};
