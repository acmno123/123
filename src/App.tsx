import { Component, ErrorInfo, ReactNode, useEffect, useRef, useState } from 'react';
import { ActionWheelModal } from './components/ActionWheelModal';
import { BudaiFullMapModal } from './components/BudaiFullMapModal';
import { DesktopHud } from './components/DesktopHud';
import { IntroCutsceneOverlay } from './components/IntroCutsceneOverlay';
import { LivePartnerModal } from './components/LivePartnerModal';
import { LockpickModal } from './components/LockpickModal';
import { MobileHud } from './components/MobileHud';
import { MultiplayerModal } from './components/MultiplayerModal';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { VehicleWorkshopModal } from './components/VehicleWorkshopModal';
import { signInWithGooglePopup, signOutFirebase, subscribeFirebaseAuth } from './firebase';
import { BudaiEngine } from './game/BudaiEngine';
import { HudSnapshot, PlatformMode, SaveSlotId, TimeOfDay } from './types/game';

interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || '發生未預期的系統錯誤' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Budai Coast ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911] p-6 text-slate-100">
          <div className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-[#0f172a] p-6 shadow-2xl">
            <div className="text-xs font-black tracking-widest text-rose-400 uppercase">
              SYSTEM NOTICE · 雲端或系統異常
            </div>
            <h2 className="mt-1 text-xl font-black text-white">雲端存檔連線發生問題</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              本機存檔仍安全保留於瀏覽器內。您可先返回遊戲繼續以本機存檔遊玩，或重新載入頁面再試一次。
            </p>
            <div className="mt-3 max-h-28 overflow-auto rounded-lg border border-white/10 bg-[#080c14] p-2.5 text-[11px] font-mono-num text-rose-300">
              {this.state.message}
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  this.props.onReset?.();
                  this.setState({ hasError: false, message: '' });
                }}
                className="flex-1 h-10 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer"
              >
                返回遊戲（本機模式）
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="h-10 px-4 rounded-xl bg-[#080c14] hover:bg-slate-800 border border-white/15 text-slate-200 text-xs font-bold cursor-pointer"
              >
                重新整理
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function detectInitialPlatform(): PlatformMode {
  if (typeof window === 'undefined') return 'desktop';
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const isIpadOrTablet =
    /iPad|Tablet/i.test(navigator.userAgent) ||
    (coarsePointer && Math.min(window.innerWidth, window.innerHeight) >= 680);
  if (isIpadOrTablet) return 'tablet';
  const mobileUa = /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent);
  return coarsePointer || mobileUa || window.innerWidth < 768 ? 'mobile' : 'desktop';
}

function formatWorldClock(hourFloat: number): string {
  const h = Math.floor(hourFloat) % 24;
  const m = Math.floor((hourFloat - Math.floor(hourFloat)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  wastedReason: 'wasted',
  platform: detectInitialPlatform(),
  timeOfDay: 'sunset',
  worldHour: 18,
  weather: 'clear',
  weatherLabel: '晴朗',
  roadWetness: 0,
  tireGrip: 1,
  renderScale: 1,
  cameraMode: 'chase',
  protagonist: 'ahhai',
  protagonistName: '阿海 Ah-Hai',
  skyZoomActive: false,
  bloomEnabled: false,
  activeTool: 'unarmed',
  flashlightOn: false,
  radioStation: 'auto',
  radioLabel: '自動區域音軌',
  cash: 1200,
  health: 100,
  armor: 50,
  hitFlash: 0,
  wantedLevel: 0,
  wantedCooldown: 0,
  inVehicle: false,
  vehicleName: '步行探索',
  vehicleKind: null,
  speedKmh: 0,
  nitro: 100,
  district: '布袋觀光魚市 · 中山路',
  bgmLabel: '布袋漁港海風 Chill-Hop',
  bgmEnabled: true,
  nearVehiclePrompt: null,
  nearActionPrompt: null,
  playerX: -92,
  playerZ: 16,
  playerYaw: 0,
  camYaw: Math.PI,
  packagesFound: 0,
  packagesTotal: 24,
  salvageFound: 0,
  salvageTotal: 10,
  speedTrapsCleared: 0,
  saltBags: 0,
  saltDryingActive: false,
  saltDryingProgress: 0,
  saltDryingSecondsLeft: 0,
  mission: {
    active: false,
    id: null,
    title: '',
    objective: '',
    timeLeft: 0,
    targetX: 0,
    targetZ: 0,
    progress: 0,
    total: 0,
  },
  story: {
    chapter: 1,
    totalChapters: 18,
    chapterTitle: '第 1 章：港灣暗流',
    objective: '駕車跨越布新橋，前往「高跟鞋教堂海景公園」北側與線人會合',
    targetX: -220,
    targetZ: -162,
    completed: false,
    activeDialogue: null,
  },
  intro: {
    shotIndex: 0,
    progress: 0,
    captionTitle: '嘉義縣布袋鎮 · BUDAI COAST',
    captionSubtitle: '海風吹過高跟鞋教堂與觀光魚市——大布袋的暗流正式揭開序幕',
  },
  lockpick: {
    active: false,
    vehicleId: null,
    vehicleName: '',
    difficulty: 3,
    currentPin: 0,
    pinsUnlocked: [false, false, false],
    cursorPos: 0.5,
    targetCenter: 0.5,
    targetWidth: 0.18,
    tension: 100,
    lastFeedback: 'none',
  },
  workshop: {
    vehicleId: 1,
    vehicleName: '布袋黑金 GT 跑車',
    vehicleKind: 'sports',
    paintHex: 0x111827,
    rimStyle: 'classic_5spoke',
    rimColorHex: 0xd4d8e0,
    accelLevel: 0,
    topSpeedLevel: 0,
    maxUpgradeLevel: 5,
    baseAccel: 30,
    baseMaxSpeedKmh: 205,
    effectiveAccel: 30,
    effectiveMaxSpeedKmh: 205,
  },
  gpsTarget: null,
  blips: [],
  toastMessage: null,
  isMuted: false,
  fps: 60,
  mpConnected: false,
  mpConnecting: false,
  mpClientId: '',
  mpRoom: '',
  mpPlayerName: '海港車手',
  mpPlayers: [],
  mpChat: [],
  hasLocalSave: false,
  lastSavedAt: null,
  saveSlots: [],
  cloudUser: null,
  cloudSyncing: false,
};

function BudaiAppContent({ onFatalError }: { onFatalError: (err: Error) => void }) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BudaiEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [showFullMap, setShowFullMap] = useState(false);
  const [showLivePartner, setShowLivePartner] = useState(false);
  const [showActionWheel, setShowActionWheel] = useState(false);
  const [showMultiplayer, setShowMultiplayer] = useState(false);
  const [showWorkshop, setShowWorkshop] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const anyModal = showWorkshop || showFullMap || showActionWheel || showMultiplayer || showLivePartner;
    engineRef.current?.setUiBlockingInput(anyModal);
  }, [showWorkshop, showFullMap, showActionWheel, showMultiplayer, showLivePartner]);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    document.body.dataset.state = hud.phase === 'wasted' ? 'gameover' : hud.phase;
  }, [hud.phase]);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const initialMode = detectInitialPlatform();
    const engine = new BudaiEngine(mountEl, initialMode, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    engine.setSaveErrorHandler((err) => {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      if (
        errorObj.message.includes('the client is offline') ||
        errorObj.message.includes('Backend didn\'t respond') ||
        errorObj.message.includes('Failed to get document because the client is offline')
      ) {
        setAuthError('目前無法連線至 Firebase 雲端伺服器，已切換為本機存檔模式。');
        return;
      }
      onFatalError(errorObj);
    });

    const unsubAuth = subscribeFirebaseAuth((user) => {
      void engine.refreshSaveSlots(
        user
          ? {
              uid: user.uid,
              displayName: user.displayName || user.email || 'Google 玩家',
              emailVerified: user.emailVerified,
            }
          : null
      );
    });

    const autostart = new URLSearchParams(window.location.search).get('autostart') === '1';
    if (autostart) {
      engine.startGame(true);
    }

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Escape') {
        setShowWorkshop(false);
        setShowFullMap(false);
        setShowActionWheel(false);
        setShowMultiplayer(false);
        setShowLivePartner(false);
        return;
      }
      if (e.code === 'KeyM') {
        setShowFullMap((prev) => !prev);
      } else if (e.code === 'Tab' || e.code === 'KeyQ') {
        e.preventDefault();
        setShowActionWheel((prev) => !prev);
      } else if (e.code === 'KeyL') {
        setShowMultiplayer((prev) => !prev);
      } else if (e.code === 'KeyB') {
        setShowWorkshop((prev) => !prev);
      } else if (e.code === 'F5') {
        e.preventDefault();
        void engineRef.current?.saveProgress('autosave', true);
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      unsubAuth();
      engine.setSaveErrorHandler(null);
      engine.dispose();
      engineRef.current = null;
    };
  }, [onFatalError]);

  const handleSelectPlatform = (mode: PlatformMode) => {
    engineRef.current?.setPlatformMode(mode);
  };

  const handleSelectTimeOfDay = (tod: TimeOfDay) => {
    engineRef.current?.applyTimeOfDay(tod);
    setHud((prev) => ({ ...prev, timeOfDay: tod }));
  };

  const handleSignInGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      setAuthError(err instanceof Error ? err.message : 'Google 登入失敗，請稍後再試');
    }
  };

  const handleSignOutGoogle = async () => {
    setAuthError(null);
    try {
      await signOutFirebase();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '登出失敗');
    }
  };

  const handleSaveSlot = (slotId: SaveSlotId) => {
    void engineRef.current?.saveProgress(slotId, true);
  };

  const handleLoadSlot = (slotId: SaveSlotId) => {
    engineRef.current?.loadSlotProgress(slotId);
  };

  const handleDeleteSlot = (slotId: SaveSlotId) => {
    void engineRef.current?.deleteSlotProgress(slotId);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#080c14]">
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <div ref={canvasMountRef} className="w-full h-full" />

      {hud.phase === 'title' && (
        <TitleScreen
          platform={hud.platform}
          timeOfDay={hud.timeOfDay}
          saveSlots={hud.saveSlots}
          cloudUser={hud.cloudUser}
          cloudSyncing={hud.cloudSyncing}
          authError={authError}
          onSelectPlatform={handleSelectPlatform}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onStart={() => engineRef.current?.startNewGame()}
          onContinueSaved={() => engineRef.current?.continueSavedGame()}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={handleDeleteSlot}
          onSignInGoogle={() => void handleSignInGoogle()}
          onSignOutGoogle={() => void handleSignOutGoogle()}
        />
      )}

      {hud.phase === 'intro' && (
        <IntroCutsceneOverlay
          intro={hud.intro}
          onSkip={() => engineRef.current?.skipIntro()}
        />
      )}

      {hud.phase === 'playing' && hud.platform === 'desktop' && (
        <DesktopHud
          hud={hud}
          onPause={() => engineRef.current?.togglePause()}
          onOpenMap={() => setShowFullMap(true)}
          onSwitchToTablet={() => handleSelectPlatform('tablet')}
          onSwitchProtagonist={() => engineRef.current?.switchProtagonist()}
          onCycleTime={() => engineRef.current?.cycleTimeOfDay()}
          onCycleCamera={() => engineRef.current?.cycleCameraMode()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onCycleRadio={() => engineRef.current?.cycleRadioStation()}
          onOpenActionWheel={() => setShowActionWheel(true)}
          onOpenMultiplayer={() => setShowMultiplayer(true)}
          onToggleBloom={() => engineRef.current?.toggleBloom()}
          onUseCamera={() => engineRef.current?.useCameraPhotoCheckin()}
          onOpenLivePartner={() => setShowLivePartner(true)}
          onOpenWorkshop={() => setShowWorkshop(true)}
          onCycleWeather={() => engineRef.current?.cycleWeather()}
          onQuickSave={() => handleSaveSlot('autosave')}
        />
      )}

      {hud.phase === 'playing' && (hud.platform === 'mobile' || hud.platform === 'tablet') && (
        <MobileHud
          hud={hud}
          onInput={(patch) => engineRef.current?.setMobileInput(patch)}
          onToggleVehicle={() => engineRef.current?.triggerVehicleToggle()}
          onAction={() => engineRef.current?.triggerAction()}
          onPause={() => engineRef.current?.togglePause()}
          onOpenMap={() => setShowFullMap(true)}
          onSwitchToDesktop={() => handleSelectPlatform('desktop')}
          onSwitchProtagonist={() => engineRef.current?.switchProtagonist()}
          onCycleTime={() => engineRef.current?.cycleTimeOfDay()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onCycleRadio={() => engineRef.current?.cycleRadioStation()}
          onOpenActionWheel={() => setShowActionWheel(true)}
          onOpenMultiplayer={() => setShowMultiplayer(true)}
          onUseCamera={() => engineRef.current?.useCameraPhotoCheckin()}
          onOpenLivePartner={() => setShowLivePartner(true)}
          onCycleWeather={() => engineRef.current?.cycleWeather()}
          onOpenWorkshop={() => setShowWorkshop(true)}
          onQuickSave={() => handleSaveSlot('autosave')}
        />
      )}

      {(hud.phase === 'paused' || hud.phase === 'wasted') && (
        <PauseModal
          hud={hud}
          authError={authError}
          onResume={() => engineRef.current?.togglePause()}
          onRespawn={() => engineRef.current?.startGame()}
          onSwitchPlatform={handleSelectPlatform}
          onCycleTime={() => engineRef.current?.cycleTimeOfDay()}
          onToggleBloom={() => engineRef.current?.toggleBloom()}
          onSaveSlot={handleSaveSlot}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={handleDeleteSlot}
          onSignInGoogle={() => void handleSignInGoogle()}
          onSignOutGoogle={() => void handleSignOutGoogle()}
        />
      )}

      {showFullMap && hud.phase === 'playing' && (
        <BudaiFullMapModal
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          playerYaw={hud.playerYaw}
          gpsTarget={hud.gpsTarget}
          blips={hud.blips}
          mission={hud.mission}
          story={hud.story}
          onSetGps={(x, z, name) => engineRef.current?.setGpsTarget(x, z, name)}
          onFastTravel={(x, z, name) => engineRef.current?.teleportTo(x, z, name)}
          onClearGps={() => engineRef.current?.clearGpsTarget()}
          onClose={() => setShowFullMap(false)}
          worldClock={formatWorldClock(hud.worldHour)}
          weatherLabel={hud.weatherLabel}
        />
      )}

      {showActionWheel && hud.phase === 'playing' && (
        <ActionWheelModal
          activeTool={hud.activeTool}
          radioStation={hud.radioStation}
          cash={hud.cash}
          health={hud.health}
          onSelectTool={(tool) => engineRef.current?.selectTool(tool)}
          onSelectRadio={(st) => engineRef.current?.setRadioStation(st)}
          onClose={() => setShowActionWheel(false)}
        />
      )}

      {showMultiplayer && hud.phase === 'playing' && (
        <MultiplayerModal
          connected={hud.mpConnected}
          connecting={hud.mpConnecting}
          room={hud.mpRoom}
          playerName={hud.mpPlayerName}
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          players={hud.mpPlayers}
          chat={hud.mpChat}
          onRename={(name) => engineRef.current?.setMultiplayerName(name)}
          onCreateRoom={(room, name) => engineRef.current?.createMultiplayerRoom(room, name)}
          onJoinRoom={(room, name) => engineRef.current?.joinMultiplayerRoom(room, name)}
          onLeaveRoom={() => engineRef.current?.leaveMultiplayerRoom()}
          onSendChat={(text) => engineRef.current?.sendMultiplayerChat(text)}
          onTeleportToPlayer={(id) => engineRef.current?.teleportToRemotePlayer(id)}
          onClose={() => setShowMultiplayer(false)}
        />
      )}

      {showLivePartner && hud.phase === 'playing' && (
        <LivePartnerModal
          district={hud.district}
          storyTitle={hud.story.chapterTitle}
          onClose={() => setShowLivePartner(false)}
        />
      )}

      {showWorkshop && hud.phase === 'playing' && (
        <VehicleWorkshopModal
          cash={hud.cash}
          tireGrip={hud.tireGrip}
          weatherLabel={hud.weatherLabel}
          workshop={hud.workshop}
          onBuyPaint={(hex) =>
            engineRef.current?.purchaseVehiclePaint(hex) ?? { ok: false, message: '引擎未就緒' }
          }
          onBuyRim={(style, hex) =>
            engineRef.current?.purchaseVehicleRim(style, hex) ?? { ok: false, message: '引擎未就緒' }
          }
          onUpgradeStat={(stat) =>
            engineRef.current?.upgradeVehiclePerformance(stat) ?? { ok: false, message: '引擎未就緒' }
          }
          onClose={() => setShowWorkshop(false)}
        />
      )}

      {hud.phase === 'playing' && hud.lockpick.active && (
        <LockpickModal
          lockpick={hud.lockpick}
          onMovePick={(dir) => engineRef.current?.nudgeLockpick(dir)}
          onTryPin={() => engineRef.current?.attemptLockpickPin()}
          onSmashWindow={() => engineRef.current?.smashLockedVehicleWindow()}
          onCancel={() => engineRef.current?.cancelLockpick()}
        />
      )}
    </div>
  );
}

function FatalErrorTrigger({ error }: { error: Error | null }): null {
  if (error) {
    throw error;
  }
  return null;
}

export default function App() {
  const [fatalError, setFatalError] = useState<Error | null>(null);

  return (
    <AppErrorBoundary onReset={() => setFatalError(null)}>
      <FatalErrorTrigger error={fatalError} />
      <BudaiAppContent onFatalError={setFatalError} />
    </AppErrorBoundary>
  );
}
