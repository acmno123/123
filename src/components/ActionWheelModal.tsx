import React from 'react';
import {
  Camera,
  Flashlight,
  Hand,
  KeyRound,
  Radio,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { RADIO_STATION_LABELS } from '../game/audio';
import { PlayerToolId, RadioStationId } from '../types/game';

interface ActionWheelModalProps {
  activeTool: PlayerToolId;
  radioStation: RadioStationId;
  cash: number;
  health: number;
  onSelectTool: (tool: PlayerToolId) => void;
  onSelectRadio: (station: RadioStationId) => void;
  onClose: () => void;
}

const TOOL_ITEMS: Array<{
  id: PlayerToolId;
  title: string;
  desc: string;
  accent: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'unarmed',
    title: '徒手自由行動',
    desc: '標準靈活移動與駕駛狀態，不佔視野照明',
    accent: 'border-slate-400/50 text-slate-200',
    icon: Hand,
  },
  {
    id: 'flashlight',
    title: '戰術強光手電筒',
    desc: '開啟隨身 SpotLight 聚光照明，適合夜晚與建築室內探險',
    accent: 'border-amber-400/70 text-amber-300',
    icon: Flashlight,
  },
  {
    id: 'camera',
    title: 'Leonida 海岸相機',
    desc: '裝備後按 E 或點擊快門立即打卡攝影，每張獲得 +$350 賞金',
    accent: 'border-sky-400/70 text-sky-300',
    icon: Camera,
  },
  {
    id: 'lockpick_kit',
    title: '萬能撬鎖組',
    desc: '提升路邊停放車輛撬鎖成功區間與鋼絲耐力',
    accent: 'border-emerald-400/70 text-emerald-300',
    icon: KeyRound,
  },
  {
    id: 'oyster_meal',
    title: '鮮蚵能量便當 (-$80)',
    desc: '即時進食回復 +45 生命值（補血補給道具）',
    accent: 'border-rose-400/70 text-rose-300',
    icon: UtensilsCrossed,
  },
];

const RADIO_LIST: RadioStationId[] = ['auto', 'chill', 'synthwave', 'folk', 'hiphop', 'off'];

export const ActionWheelModal: React.FC<ActionWheelModalProps> = ({
  activeTool,
  radioStation,
  cash,
  health,
  onSelectTool,
  onSelectRadio,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060911]/86 p-4 pointer-events-auto">
      <div className="w-full max-w-2xl bg-[#0b111c] border border-rose-400/40 rounded-2xl p-5 shadow-2xl flex flex-col gap-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <div className="text-[11px] font-bold tracking-widest uppercase text-rose-400">
              VICE-COASTAL TACTICAL WHEEL · TAB / Q
            </div>
            <h2 className="text-xl font-black text-white mt-0.5 font-display">
              隨身工具輪 & 車載電台調頻
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right text-xs font-mono-num">
              <div className="text-emerald-400 font-bold">${cash.toLocaleString()}</div>
              <div className="text-slate-400">HP {health}%</div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="h-9 w-9 rounded-lg bg-[#080c14] hover:bg-slate-800 border border-white/15 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 5 Tools Grid */}
        <div>
          <div className="text-xs font-bold text-slate-400 mb-2">裝備與補給道具（點擊切換）</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {TOOL_ITEMS.map((item) => {
              const Icon = item.icon;
              const isSelected = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTool(item.id);
                    if (item.id !== 'oyster_meal') onClose();
                  }}
                  className={`text-left p-3 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
                    isSelected
                      ? 'bg-[#131d31] border-amber-400 shadow-lg'
                      : 'bg-[#080c14] border-white/10 hover:border-white/30'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg bg-[#0b111c] border flex items-center justify-center shrink-0 ${item.accent}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white truncate">{item.title}</span>
                      {isSelected && (
                        <span className="text-[10px] font-bold text-amber-400 shrink-0">已裝備</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 leading-snug">{item.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Radio Dial Switcher */}
        <div className="border-t border-white/10 pt-3">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-bold text-slate-300 flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-rose-400" />
              <span>GTA 6 海岸電台頻道（快捷鍵 R）</span>
            </span>
            <span className="text-amber-300 font-bold">{RADIO_STATION_LABELS[radioStation]}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {RADIO_LIST.map((st) => {
              const active = radioStation === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => onSelectRadio(st)}
                  className={`px-3 py-2 rounded-lg border text-xs font-bold text-left truncate cursor-pointer transition-colors ${
                    active
                      ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                      : 'bg-[#080c14] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {RADIO_STATION_LABELS[st]}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
