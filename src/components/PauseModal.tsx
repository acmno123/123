import React, { useState } from 'react';
import {
  ArrowLeft,
  HardDrive,
  Monitor,
  Play,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Sun,
  Tablet,
} from 'lucide-react';
import { BUDAI_LANDMARKS } from '../game/budaiWorld';
import { HudSnapshot, PlatformMode, SaveSlotId } from '../types/game';
import { SaveSlotsPanel } from './SaveSlotsPanel';

interface PauseModalProps {
  hud: HudSnapshot;
  authError?: string | null;
  onResume: () => void;
  onRespawn: () => void;
  onSwitchPlatform: (mode: PlatformMode) => void;
  onCycleTime: () => void;
  onToggleBloom: () => void;
  onSaveSlot: (slotId: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  hud,
  authError,
  onResume,
  onRespawn,
  onSwitchPlatform,
  onCycleTime,
  onToggleBloom,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onSignInGoogle,
  onSignOutGoogle,
}) => {
  const [showSaves, setShowSaves] = useState(false);
  const isWasted = hud.phase === 'wasted';
  const isBusted = isWasted && hud.wastedReason === 'busted';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060911]/86 p-4">
      <div
        className={`w-full ${showSaves ? 'max-w-lg' : 'max-w-md'} bg-[#0f172a] border rounded-2xl p-6 shadow-2xl max-h-[92vh] overflow-y-auto ${
          isBusted
            ? 'border-sky-400/60'
            : isWasted
              ? 'border-rose-500/60'
              : 'border-white/15'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div
              className={`text-xs font-black tracking-widest uppercase ${
                isBusted ? 'text-sky-400' : isWasted ? 'text-rose-400' : 'text-amber-400'
              }`}
            >
              {isBusted
                ? 'BUSTED · 警方拘捕'
                : isWasted
                  ? 'WASTED · 生命值歸零'
                  : 'PAUSED · 遊戲暫停'}
            </div>
            <h2 className="text-2xl font-black text-white mt-1 font-display">
              {showSaves
                ? '存檔紀錄與雲端同步'
                : isBusted
                  ? '你在布袋街頭被警方壓制了'
                  : isWasted
                    ? '你倒在布袋海港街頭了'
                    : '嘉義布袋鎮自由探索'}
            </h2>
          </div>

          {!isWasted && (
            <button
              type="button"
              onClick={() => setShowSaves((v) => !v)}
              className={`h-9 px-3 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 ${
                showSaves
                  ? 'bg-slate-800 border-white/20 text-white'
                  : 'bg-[#080c14] hover:bg-slate-800 border-emerald-400/45 text-emerald-300'
              }`}
            >
              {showSaves ? <ArrowLeft className="w-3.5 h-3.5" /> : <HardDrive className="w-3.5 h-3.5" />}
              <span>{showSaves ? '返回選單' : `存檔槽 (${hud.saveSlots.length})`}</span>
            </button>
          )}
        </div>

        {showSaves && !isWasted ? (
          <div className="mt-4">
            <SaveSlotsPanel
              mode="pause"
              saveSlots={hud.saveSlots}
              cloudUser={hud.cloudUser}
              cloudSyncing={hud.cloudSyncing}
              authError={authError}
              onSaveSlot={(slotId) => onSaveSlot(slotId)}
              onLoadSlot={(slotId) => {
                setShowSaves(false);
                onLoadSlot(slotId);
              }}
              onDeleteSlot={onDeleteSlot}
              onSignInGoogle={onSignInGoogle}
              onSignOutGoogle={onSignOutGoogle}
            />
          </div>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-3 gap-2 bg-[#080c14] border border-white/10 rounded-xl p-3 text-center font-mono-num">
              <div>
                <div className="text-[11px] text-slate-400">持有現金</div>
                <div className="text-sm font-bold text-emerald-400 mt-0.5">${hud.cash.toLocaleString()}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">主線進度</div>
                <div className="text-sm font-bold text-rose-400 mt-0.5">
                  第 {hud.story.chapter}/{hud.story.totalChapters} 章
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">目前區域</div>
                <div className="text-xs font-bold text-white mt-1 truncate">{hud.district}</div>
              </div>
            </div>

            {/* Landmarks quick guide */}
            <div className="mt-4">
              <div className="text-xs font-medium text-slate-400 mb-2">布袋鎮與北門地標指南</div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {BUDAI_LANDMARKS.slice(0, 8).map((lm) => (
                  <div
                    key={lm.id}
                    className="flex items-center gap-2 bg-[#080c14] px-2.5 py-1.5 rounded-lg border border-white/8"
                  >
                    <span
                      className="w-2 h-2 rounded-sm shrink-0"
                      style={{ backgroundColor: lm.color }}
                    />
                    <span className="text-slate-200 truncate">{lm.name}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* 3-Tier Platform Switcher */}
            <div className="mt-4 grid grid-cols-3 gap-2">
              <button
                onClick={() => onSwitchPlatform('desktop')}
                className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  hud.platform === 'desktop'
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-[#080c14] text-slate-300 border-white/15'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>電腦 60FPS</span>
              </button>
              <button
                onClick={() => onSwitchPlatform('tablet')}
                className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  hud.platform === 'tablet'
                    ? 'bg-sky-400 text-slate-950 border-sky-300'
                    : 'bg-[#080c14] text-slate-300 border-white/15'
                }`}
              >
                <Tablet className="w-3.5 h-3.5" />
                <span>平板高畫質</span>
              </button>
              <button
                onClick={() => onSwitchPlatform('mobile')}
                className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  hud.platform === 'mobile'
                    ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                    : 'bg-[#080c14] text-slate-300 border-white/15'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>手機流暢</span>
              </button>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                onClick={isWasted ? onRespawn : onResume}
                className="flex-1 min-w-[140px] h-11 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {isWasted ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                <span>{isWasted ? '於布袋漁市重生' : '繼續遊戲'}</span>
              </button>

              {!isWasted && (
                <button
                  type="button"
                  onClick={() => onSaveSlot('slot_1')}
                  className="h-11 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>保存進度</span>
                </button>
              )}

              {hud.platform === 'desktop' && (
                <button
                  onClick={onToggleBloom}
                  className="h-11 px-3 rounded-xl bg-[#080c14] hover:bg-slate-800 border border-white/15 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>{hud.bloomEnabled ? '光暈開' : '直連60FPS'}</span>
                </button>
              )}

              <button
                onClick={onCycleTime}
                className="h-11 px-3 rounded-xl bg-[#080c14] hover:bg-slate-800 border border-white/15 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Sun className="w-4 h-4 text-amber-400" />
                <span>天色</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
