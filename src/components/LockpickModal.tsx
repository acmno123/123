import React from 'react';
import { LockpickState } from '../types/game';

interface LockpickModalProps {
  lockpick: LockpickState;
  onMovePick: (dir: -1 | 0 | 1) => void;
  onTryPin: () => void;
  onSmashWindow: () => void;
  onCancel: () => void;
}

export const LockpickModal: React.FC<LockpickModalProps> = ({
  lockpick,
  onMovePick,
  onTryPin,
  onSmashWindow,
  onCancel,
}) => {
  if (!lockpick.active) return null;

  const zoneLeft = Math.max(0, Math.min(100, (lockpick.targetCenter - lockpick.targetWidth * 0.55) * 100));
  const zoneWidth = Math.max(4, Math.min(100 - zoneLeft, lockpick.targetWidth * 1.1 * 100));
  const cursorLeft = Math.max(1, Math.min(99, lockpick.cursorPos * 100));
  const inSweetSpot =
    Math.abs(lockpick.cursorPos - lockpick.targetCenter) <= lockpick.targetWidth * 0.55;
  const totalPins = lockpick.pinsUnlocked.length;
  const unlockedCount = lockpick.pinsUnlocked.filter(Boolean).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 px-4 select-none">
      <div className="w-full max-w-md rounded-2xl border border-amber-400/35 bg-slate-900 p-5 shadow-2xl text-slate-100">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="text-[11px] font-bold tracking-widest uppercase text-amber-400">
              路邊車輛竊取 · 選擇突破方式
            </div>
            <h3 className="mt-0.5 text-lg font-black text-white">{lockpick.vehicleName}</h3>
            <p className="text-xs text-slate-400">
              難度 Lv.{lockpick.difficulty} · 鎖芯進度 {unlockedCount}/{totalPins}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-700"
          >
            放棄 [Esc]
          </button>
        </div>

        {/* Tumbler Pin Visualization */}
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/90 p-3.5">
          <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>機械鎖芯彈子</span>
            <span className="font-mono text-amber-300">
              撬針耐久 {Math.max(0, Math.round(lockpick.tension))}%
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2.5 py-1">
            {lockpick.pinsUnlocked.map((unlocked, idx) => {
              const isCurrent = idx === lockpick.currentPin && !unlocked;
              return (
                <div
                  key={idx}
                  className={`flex h-16 flex-col items-center justify-end rounded-lg border p-1.5 transition-colors ${
                    unlocked
                      ? 'border-emerald-500/60 bg-emerald-950/40'
                      : isCurrent
                      ? 'border-amber-400/70 bg-amber-950/35'
                      : 'border-slate-800 bg-slate-900/70'
                  }`}
                >
                  <div
                    className={`w-3.5 rounded-t-sm transition-all duration-150 ${
                      unlocked
                        ? 'h-9 bg-emerald-400'
                        : isCurrent
                        ? 'h-6 bg-amber-400'
                        : 'h-4 bg-slate-600'
                    }`}
                  />
                  <span className="mt-1 text-[10px] font-bold text-slate-300">
                    {unlocked ? '開' : `#${idx + 1}`}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Tension Bar */}
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full transition-all duration-150 ${
                lockpick.tension > 45
                  ? 'bg-emerald-400'
                  : lockpick.tension > 20
                  ? 'bg-amber-400'
                  : 'bg-rose-500'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, lockpick.tension))}%` }}
            />
          </div>
        </div>

        {/* Interactive Sliding Pick Track */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200">
              將撬針滑入亮區後按下 <span className="text-amber-300 font-bold">Space / E</span> 撥動
            </span>
            <span
              className={`font-bold ${
                inSweetSpot ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              {inSweetSpot ? '對準咬合點！' : '微調位置中'}
            </span>
          </div>

          <div className="relative h-8 w-full overflow-hidden rounded-lg border border-slate-700 bg-slate-950">
            {/* Sweet Zone */}
            <div
              className={`absolute top-0 bottom-0 transition-colors ${
                inSweetSpot
                  ? 'bg-emerald-500/35 border-x border-emerald-400'
                  : 'bg-amber-500/25 border-x border-amber-400/70'
              }`}
              style={{ left: `${zoneLeft}%`, width: `${zoneWidth}%` }}
            />
            {/* Pick Cursor */}
            <div
              className="absolute top-0.5 bottom-0.5 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
              style={{ left: `${cursorLeft}%` }}
            />
          </div>

          {lockpick.lastFeedback !== 'none' && (
            <div
              className={`mt-2 text-center text-xs font-bold ${
                lockpick.lastFeedback === 'hit' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {lockpick.lastFeedback === 'hit'
                ? '咬合成功！彈子已扣上'
                : '角度偏差！撬針受力受損'}
            </div>
          )}
        </div>

        {/* Touch & Keyboard Controls for Lockpicking */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onPointerDown={() => onMovePick(-1)}
            onPointerUp={() => onMovePick(0)}
            onPointerLeave={() => onMovePick(0)}
            onPointerCancel={() => onMovePick(0)}
            className="rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-bold text-slate-100 active:bg-slate-700"
          >
            ◀ 左移 [A / ←]
          </button>
          <button
            type="button"
            onClick={onTryPin}
            className="rounded-xl border border-amber-400/60 bg-amber-500 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-400 active:scale-[0.98]"
          >
            撥動彈子 [Space]
          </button>
          <button
            type="button"
            onPointerDown={() => onMovePick(1)}
            onPointerUp={() => onMovePick(0)}
            onPointerLeave={() => onMovePick(0)}
            onPointerCancel={() => onMovePick(0)}
            className="rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-bold text-slate-100 active:bg-slate-700"
          >
            右移 [D / →] ▶
          </button>
        </div>

        {/* Option B: Brute-Force Smash Window */}
        <div className="mt-4 border-t border-slate-800 pt-3.5">
          <button
            type="button"
            onClick={onSmashWindow}
            className="flex w-full items-center justify-between rounded-xl border border-rose-500/60 bg-rose-600/20 px-4 py-2.5 text-left transition hover:bg-rose-600/30 active:scale-[0.99]"
          >
            <div>
              <div className="text-sm font-black text-rose-300">
                敲破車窗直接開走 [按 G 鍵]
              </div>
              <div className="text-[11px] text-rose-200/80">
                立即發動車輛，但會觸發防盜警報與 +1 ★ 通緝
              </div>
            </div>
            <span className="rounded-md bg-rose-500 px-2.5 py-1 text-xs font-black text-white">
              強行破窗
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
