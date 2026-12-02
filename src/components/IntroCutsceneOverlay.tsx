import React from 'react';
import { FastForward } from 'lucide-react';
import { IntroState } from '../types/game';

interface IntroCutsceneOverlayProps {
  intro: IntroState;
  onSkip: () => void;
}

export const IntroCutsceneOverlay: React.FC<IntroCutsceneOverlayProps> = ({
  intro,
  onSkip,
}) => {
  const pct = Math.round(intro.progress * 100);

  return (
    <div className="fixed inset-0 z-25 pointer-events-none flex flex-col justify-between">
      {/* Top 2.35:1 Cinema Letterbox Bar */}
      <div className="h-[11vh] min-h-[64px] bg-[#04070d] border-b border-white/10 px-6 sm:px-10 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-bold tracking-[0.25em] text-amber-400 uppercase">
            BUDAI COAST · OPENING SEQUENCE
          </span>
          <span className="text-xs text-slate-400 font-mono-num hidden sm:inline">
            SHOT 0{intro.shotIndex + 1} / 03
          </span>
        </div>

        <button
          type="button"
          onClick={onSkip}
          className="pointer-events-auto h-9 px-4 rounded-lg bg-[#111827] hover:bg-amber-400 hover:text-slate-950 border border-white/20 text-slate-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <FastForward className="w-3.5 h-3.5" />
          <span>跳過動畫 (Space)</span>
        </button>
      </div>

      {/* Bottom 2.35:1 Cinema Letterbox Bar with GTA 6 Style Caption & Subtitles */}
      <div className="h-[15vh] min-h-[104px] bg-[#04070d] border-t border-white/10 px-6 sm:px-10 flex flex-col justify-center gap-2">
        <div className="max-w-3xl mx-auto w-full flex flex-col items-center text-center gap-1">
          <div className="text-xs sm:text-sm font-black tracking-[0.18em] text-amber-400 uppercase font-display">
            {intro.captionTitle}
          </div>
          <p className="text-sm sm:text-base font-medium text-white tracking-wide leading-relaxed">
            {intro.captionSubtitle}
          </p>
        </div>

        <div className="max-w-md mx-auto w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-1">
          <div
            className="h-full bg-gradient-to-r from-amber-400 via-rose-400 to-sky-400 transition-[width] duration-100"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
};
