import React, { useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  HardDrive,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { CloudUserSummary, SaveSlotId, SaveSlotSummary } from '../types/game';
import { SAVE_SLOTS, SAVE_SLOT_LABELS } from '../game/saveSystem';

interface SaveSlotsPanelProps {
  mode: 'title' | 'pause';
  saveSlots: SaveSlotSummary[];
  cloudUser: CloudUserSummary | null;
  cloudSyncing: boolean;
  authError?: string | null;
  onSaveSlot?: (slotId: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
}

function formatSavedTime(ms: number): string {
  try {
    const d = new Date(ms);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${m}/${day} ${hh}:${mm}`;
  } catch {
    return '剛剛';
  }
}

export const SaveSlotsPanel: React.FC<SaveSlotsPanelProps> = ({
  mode,
  saveSlots,
  cloudUser,
  cloudSyncing,
  authError,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onSignInGoogle,
  onSignOutGoogle,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<SaveSlotId | null>(null);

  const slotMap = new Map<SaveSlotId, SaveSlotSummary>();
  for (const s of saveSlots) {
    slotMap.set(s.slotId, s);
  }

  return (
    <div className="space-y-3">
      {/* Cloud Account Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#080c14] border border-white/12 rounded-xl px-3.5 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {cloudUser ? (
            <Cloud className="w-4 h-4 text-sky-400 shrink-0" />
          ) : (
            <HardDrive className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
              <span>{cloudUser ? `${cloudUser.displayName} · 雲端同步已啟用` : '本機瀏覽器自動存檔'}</span>
              {cloudSyncing && <RefreshCw className="w-3 h-3 text-sky-400 animate-spin shrink-0" />}
            </div>
            <div className="text-[11px] text-slate-400">
              {cloudUser
                ? '本機與 Google Firestore 帳號雙端備份'
                : '無需登入即可本機保存；登入 Google 可跨裝置同步'}
            </div>
          </div>
        </div>

        {cloudUser ? (
          <button
            type="button"
            onClick={onSignOutGoogle}
            className="h-8 px-2.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-white/12 text-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-400" />
            <span>登出</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignInGoogle}
            className="h-8 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Google 雲端登入</span>
          </button>
        )}
      </div>

      {authError && (
        <div className="bg-rose-950/70 border border-rose-500/40 rounded-lg px-3 py-2 text-xs text-rose-200">
          {authError}
        </div>
      )}

      {/* Save Slots List */}
      <div className="space-y-2">
        {SAVE_SLOTS.map((slotId) => {
          const entry = slotMap.get(slotId);
          const label = SAVE_SLOT_LABELS[slotId];
          const isConfirmingDelete = confirmDeleteId === slotId;

          return (
            <div
              key={slotId}
              className="bg-[#080c14] border border-white/12 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black text-white">{label}</span>
                  {entry ? (
                    <>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                          entry.source === 'synced'
                            ? 'bg-sky-500/15 text-sky-300 border-sky-400/35'
                            : entry.source === 'cloud'
                              ? 'bg-indigo-500/15 text-indigo-300 border-indigo-400/35'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
                        }`}
                      >
                        {entry.source === 'synced'
                          ? '雙端同步'
                          : entry.source === 'cloud'
                            ? '僅雲端'
                            : '本機'}
                      </span>
                      <span className="text-[11px] font-mono-num text-slate-400">
                        {formatSavedTime(entry.savedAtMs)}
                      </span>
                    </>
                  ) : (
                    <span className="text-[11px] text-slate-500">尚無存檔紀錄</span>
                  )}
                </div>

                {entry && (
                  <div className="mt-1 flex items-center gap-2 flex-wrap text-[11px] text-slate-300">
                    <span className="text-rose-300 font-bold">第 {entry.storyChapter} 章</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-400 font-bold font-mono-num">
                      ${entry.cash.toLocaleString()}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.protagonist === 'ahhai' ? '阿海' : '小嵐'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-400 truncate max-w-[160px]">{entry.district}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {mode === 'pause' && onSaveSlot && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteId(null);
                      onSaveSlot(slotId);
                    }}
                    className="h-8 px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{entry ? '覆寫' : '保存'}</span>
                  </button>
                )}

                {entry && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteId(null);
                      onLoadSlot(slotId);
                    }}
                    className="h-8 px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>讀取</span>
                  </button>
                )}

                {entry && (
                  isConfirmingDelete ? (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        onDeleteSlot(slotId);
                      }}
                      title="再次點擊確認刪除存檔"
                      className="h-8 px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>確認刪除</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(slotId)}
                      title="刪除此存檔"
                      className="h-8 w-8 rounded-lg bg-slate-900 hover:bg-rose-950 border border-white/10 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )
                )}
              </div>
            </div>
          );
        })}
      </div>

      {!cloudUser && (
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 px-1">
          <CloudOff className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>進行主線、撿取包裹、改裝車輛或每 12 秒皆會自動保存至自動存檔。</span>
        </div>
      )}
    </div>
  );
};
