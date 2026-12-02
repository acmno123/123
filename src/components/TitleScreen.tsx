import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cloud,
  HardDrive,
  Monitor,
  Play,
  RotateCcw,
  Smartphone,
  Sparkles,
  Sun,
  Tablet,
  X,
} from 'lucide-react';
import { CloudUserSummary, PlatformMode, SaveSlotId, SaveSlotSummary, TimeOfDay } from '../types/game';
import { SaveSlotsPanel } from './SaveSlotsPanel';

interface TitleScreenProps {
  platform: PlatformMode;
  timeOfDay: TimeOfDay;
  saveSlots: SaveSlotSummary[];
  cloudUser: CloudUserSummary | null;
  cloudSyncing: boolean;
  authError?: string | null;
  onSelectPlatform: (mode: PlatformMode) => void;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
  onStart: () => void;
  onContinueSaved: () => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
}

const CHANGELOG_ENTRIES = [
  {
    version: 'v4.1 真實警匪與號誌大改版',
    date: '黃燈倒數號誌 · 高架路牌 · 破窗槍戰 · 全圖導航',
    items: [
      '紅綠燈黃燈倒數計時器：紅燈顯示 20 秒循環倒數、綠/黃燈自動關閉，左轉箭頭燈顯示獨立箭頭秒數後切回 20 秒紅燈',
      '高空懸臂深綠路牌：所有路口號誌旁與幹道皆動態掛載高於貨車淨空的單柱懸臂深綠色路牌，交流道增設單線聯絡道與號誌',
      '聚落與海岸生態擴充：北門區實景三合院與透天厝、密集區多層公寓、草地與小河流旱橋、立體層次海岸樹木',
      '海上快艇與多元挑戰：開放漁港/遊艇碼頭/商港/好美寮/北門 6 艘可駕駛快艇、海上浮標寶箱打撈與台61/台17測速門柱',
      '警員下車拔槍追擊與破窗物理：碰撞車輛不再扣人物血量，唯有警員子彈射穿車窗（玻璃先裂後碎噴飛）或命中人物才會扣血與噴血特效',
      '全圖實景與導航路線：小地圖與大地圖完整呈現河流、草地、快艇、打撈點、警力與測速門，並於戰術圖與 Google 地圖畫出導航指引路線',
      '夜色動態路燈光影：夜晚街道與魚市路燈真正點亮路面並開啟車頭遠光燈，強化電腦版 3A Bloom 與高解析陰影',
    ],
  },
  {
    version: 'v4.0 旗艦大更新',
    date: '真實 1:1 比例 · 台式街景全面進化',
    items: [
      '真實 1:1 布袋↔北門海岸比例：全區橫跨約 7.0km × 18.0km（過溝→布袋漁市/商港→好美里→南鯤鯓→井仔腳）',
      '台式雙面紅綠燈號誌：所有號誌燈箱正反雙面同步亮燈，南北/東西雙向行車都能看清燈號',
      '經典國產街車陣容：新增多世代 Toyota Altis / Camry 與 Nissan Sentra / Teana / Tiida 5D 掀背車',
      '四線道中央分隔島與路緣街屋：台17線、中山路/縣道172、商港大道升級四線道分隔島；建物貼齊人行道緣',
      '台61線雙側雙向單線交流道：西側與東側皆設北上/南下獨立 6.6m 單線匝道，合計 20 條實景匝道',
      '單人優先與自建房間連線：啟動預設離線單人 60FPS 流暢遊玩，點開連線介面可自行創建或加入房間',
    ],
  },
  {
    version: 'v3.12',
    date: '天色切換不再跳變',
    items: [
      '從黃昏到夜晚等時段切換時，環境反射會先淡出再淡入，不再瞬間跳變',
    ],
  },
  {
    version: 'v3.11',
    date: '步行與駕駛操作分離',
    items: [
      '手機與平板：油門、煞車只在車內出現；步行時改為衝刺與跳躍按鈕',
      '操作鍵改用漸層與發光樣式，視覺更接近主機遊戲的 HUD',
    ],
  },
  {
    version: 'v3.10',
    date: '手機・平板介面精簡',
    items: [
      '手機與平板的時間與天氣標籤平常隱藏，天氣變化時顯示 6 秒，或打開選單時顯示',
      '任務與導航合併成一行，進行中的任務會直接顯示剩餘時間，不再重複顯示兩行',
    ],
  },
  {
    version: 'v3.9',
    date: '小地圖任務標記・桌機介面整理',
    items: [
      '小地圖上進行中的任務標記會放大顯示，超出範圍時釘在雷達邊緣並加上光環',
      '桌機版右下的車輛儀表只在開車或靠近車輛時顯示；鮮蚵包裹與海鹽數量只在有數量時顯示',
      '桌機版移除左上角的 FPS 文字，操作鍵說明預設收起（需要時可展開）',
      '桌機版右上角的快捷按鈕預設收起，點「快捷」即可展開（M、Esc、Tab 等快捷鍵仍然有效）',
    ],
  },
  {
    version: 'v3.8',
    date: '紅綠燈循環・時段漸變・天氣切換',
    items: [
      '紅綠燈會依綠 12 秒、黃 3 秒、全紅 2 秒循環，路口兩個方向交替放行',
      '切換時段（T 鍵與選單）改為約數秒的平滑過渡，不再瞬間跳變；跨過午夜也會走最短路徑',
      '新增天氣切換：鍵盤 Y 鍵或手機選單「切換天氣」可立即測試陣雨與暴雨',
    ],
  },
  {
    version: 'v3.7',
    date: '出生點淺灘涉水',
    items: [
      '出生點西側的港口淺灘可以涉水前進（速度減慢），深水區仍然不能進入',
    ],
  },
  {
    version: 'v3.6',
    date: '天氣・日夜循環・HUD 重做',
    items: [
      '連續日夜循環：真實 1 分鐘等於遊戲 1 小時，太陽、霧、海色與街燈會隨時間平滑變化；T 鍵可直接跳到預設時段',
      '動態天氣：晴朗、多雲、陣雨、暴雨雷電輪替切換，陣雨與暴雨會下雨（室內不下），暴雨偶爾閃電',
      '手機與平板 HUD 重做：右上功能收進「選單」，上下車、氮氣、拍照、通緝與導航距離只在用得到時出現，小地圖與操作鍵縮小',
      '劇情台詞會依天氣改變（第 1、2、5、8 章），例如暴雨中的風車海堤會提醒不要逞強',
      '大地圖與桌機時段按鈕會顯示遊戲時間與天氣；新增「布袋戲偶急送登台」支線任務',
      '效能：FPS 偏低時先降低渲染解析度，仍不足才縮短遠景；畫面節奏限制在 60FPS（硬體性能不足時仍會降低）',
    ],
  },
  {
    version: 'v3.5',
    date: '多人連線 · 100% 60FPS · GTA6 機制',
    items: [
      '真實線上多人連線 (/mp)：支援同房跨裝置飆車、3D 玩家頭頂名牌與車輛同步、雷達即時定位與隊友聊天',
      '電腦版 100% 60FPS 直連優化：預設硬體 MSAA 渲染（Bloom 可即時開關）、Poly Haven CC0 高解析法線與粗糙度材質',
      'GTA 6 完整互動體驗：高空雲層俯衝切換阿海/小嵐 (V)、5 頻道車載電台 (R)、工具輪 (Tab/Q：手電筒、打卡相機 +$350、萬能撬鎖組、便當)、WASTED/BUSTED 慢動作特效',
      '修復 Vite __dirname 警告、WebSocket 連線異常與小嵐 Live 語音頻道 404 問題',
    ],
  },
  {
    version: 'v3.4',
    date: '海岸寫實與偷車機制',
    items: [
      '台61線高架升級：寫實瀝青路肩與震動標線、箱梁橋墩帽梁、隔音牆、反光導標與 269K–274K 門架',
      '路邊停車與偷車雙選：全鎮 22 格路邊停車格，可按鍵盤 A/D + Space 精緻撬鎖，或按 G 敲破車窗直入',
      '全鎮街道與住宅電線桿：水泥電線桿、變壓器與架空電線沿街鋪設，每條巷弄與住宅皆補齊路燈',
    ],
  },
  {
    version: 'v3.3',
    date: '南延北門與鹽田打工',
    items: [
      '台61線與台17線向南延伸至台南北門南鯤鯓、水晶教堂與井仔腳瓦盤鹽田（18 章主線）',
      '鹽田真實曬鹽打工：10 秒日曬結晶每次收成 5 包海鹽，每 5 包可售 $200',
    ],
  },
  {
    version: 'v3.2',
    date: '真實建築與校園擴充',
    items: [
      '布袋 11 所學校校區實景與校內學生 NPC、可進入建物室內休息與補給互動',
      '修正高架橋下誤傳送至橋面的高度判定 BUG，強化海浪波紋材質',
    ],
  },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  platform,
  timeOfDay,
  saveSlots,
  cloudUser,
  cloudSyncing,
  authError,
  onSelectPlatform,
  onSelectTimeOfDay,
  onStart,
  onContinueSaved,
  onLoadSlot,
  onDeleteSlot,
  onSignInGoogle,
  onSignOutGoogle,
}) => {
  const [showOlderLogs, setShowOlderLogs] = useState(false);
  const [showSaveManager, setShowSaveManager] = useState(false);
  const latestSave = saveSlots[0] ?? null;

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between bg-gradient-to-r from-[#060911]/92 via-[#060911]/60 to-[#060911]/25 p-5 sm:p-8 md:p-12 overflow-y-auto">
      <div aria-hidden="true" className="budai-title-glow" />
      {/* Top Location Line (Zero-pill clean typography) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs sm:text-sm font-medium tracking-wider text-amber-400">
          嘉義縣布袋鎮 ↔ 台南市北門區 · 高跟鞋教堂 · 觀光魚市 · 洲南鹽場 · 水晶教堂 · 井仔腳鹽田
        </div>
        <div className="flex items-center gap-1.5 bg-[#0b111c]/92 border border-white/15 p-1 rounded-lg">
          {(['sunset', 'noon', 'night'] as TimeOfDay[]).map((tod) => (
            <button
              key={tod}
              onClick={() => onSelectTimeOfDay(tod)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                timeOfDay === tod
                  ? 'bg-amber-400 text-slate-950 font-bold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tod === 'sunset' ? '黃金夕陽' : tod === 'noon' ? '海風正午' : '港灣霓虹夜'}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Split: Left Title & Launch Controls + Right Visible Update Changelog */}
      <div className="my-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 py-4">
        <div className="max-w-2xl flex flex-col gap-5">
          {/* Bespoke GTA-inspired Inline SVG Title Lockup */}
          <div>
            <svg
              viewBox="0 0 650 132"
              className="w-full max-w-[500px] h-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
              aria-label="布袋風雲 BUDAI COAST"
            >
              <defs>
                <linearGradient id="budaiGold" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fde047" />
                  <stop offset="55%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#ea580c" />
                </linearGradient>
              </defs>
              <text
                x="4"
                y="72"
                fill="#ffffff"
                stroke="#090d16"
                strokeWidth="8"
                paintOrder="stroke"
                style={{
                  fontFamily: '"Noto Sans TC", sans-serif',
                  fontWeight: 900,
                  fontSize: '64px',
                  letterSpacing: '4px',
                }}
              >
                布袋風雲
              </text>
              <text
                x="6"
                y="118"
                fill="url(#budaiGold)"
                stroke="#090d16"
                strokeWidth="6"
                paintOrder="stroke"
                style={{
                  fontFamily: '"Chakra Petch", sans-serif',
                  fontWeight: 700,
                  fontSize: '32px',
                  letterSpacing: '2.5px',
                  fontStyle: 'italic',
                }}
              >
                BUDAI COAST · 雙主角海岸物語
              </text>
            </svg>
            <p className="text-sm sm:text-base text-slate-200 mt-3 max-w-xl leading-relaxed">
              扮演「阿海」與「小嵐」雙主角，體驗 1:1 真實比例嘉義布袋 ↔ 台南北門海岸世界。穿梭四線道分隔島幹道、台61線雙側單線交流道、雙面紅綠燈路口與路緣街屋，還能隨時點開連線大廳創建好友專屬飆車房間。
            </p>
          </div>

          {/* 3-Tier Graphics Selector: Desktop Ultra (Primary), Tablet HD, Mobile Smooth */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl">
            <button
              onClick={() => onSelectPlatform('desktop')}
              className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                platform === 'desktop'
                  ? 'bg-[#0e1628] border-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.16)]'
                  : 'bg-[#0a101b]/90 border-white/12 hover:border-white/30'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-bold text-sm text-white">
                  <Monitor className="w-4 h-4 text-amber-400" />
                  電腦旗艦 3A
                </span>
                {platform === 'desktop' && (
                  <span className="text-[11px] font-bold text-amber-400">主力推薦</span>
                )}
              </div>
              <p className="text-xs text-slate-300 mt-1.5 leading-snug">
                60FPS 鎖幀硬體 MSAA、幾何合併極速渲染、台灣國產街車與雙側高架交流道
              </p>
            </button>

            <button
              onClick={() => onSelectPlatform('tablet')}
              className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                platform === 'tablet'
                  ? 'bg-[#0e1628] border-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.16)]'
                  : 'bg-[#0a101b]/90 border-white/12 hover:border-white/30'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-bold text-sm text-white">
                  <Tablet className="w-4 h-4 text-sky-400" />
                  平板均衡高畫質
                </span>
                {platform === 'tablet' && (
                  <span className="text-[11px] font-bold text-sky-400">已選擇</span>
                )}
              </div>
              <p className="text-xs text-slate-300 mt-1.5 leading-snug">
                1.5x 銳利解析、中距離高畫質陰影、寬螢幕觸控踏板與高密度街景
              </p>
            </button>

            <button
              onClick={() => onSelectPlatform('mobile')}
              className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                platform === 'mobile'
                  ? 'bg-[#0e1628] border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.16)]'
                  : 'bg-[#0a101b]/90 border-white/12 hover:border-white/30'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-bold text-sm text-white">
                  <Smartphone className="w-4 h-4 text-emerald-400" />
                  手機流暢觸控
                </span>
                {platform === 'mobile' && (
                  <span className="text-[11px] font-bold text-emerald-400">已選擇</span>
                )}
              </div>
              <p className="text-xs text-slate-300 mt-1.5 leading-snug">
                60fps 動態空間回收、大尺寸虛擬方向盤與觸控撬鎖/破窗偷車
              </p>
            </button>
          </div>

          {/* Primary Start CTA */}
          <div className="flex flex-wrap items-center gap-3">
            {latestSave ? (
              <>
                <button
                  data-continue="true"
                  onClick={onContinueSaved}
                  className="h-12 px-7 rounded-xl bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-400 hover:brightness-105 text-slate-950 font-black text-base tracking-wide flex items-center gap-2.5 shadow-[0_10px_28px_rgba(16,185,129,0.3)] cursor-pointer transition-transform active:scale-95"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>
                    繼續進度（第 {latestSave.storyChapter} 章 · ${latestSave.cash.toLocaleString()}）
                  </span>
                </button>

                <button
                  data-start="true"
                  onClick={onStart}
                  className="h-12 px-5 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 hover:brightness-105 text-slate-950 font-black text-sm tracking-wide flex items-center gap-2 shadow-[0_8px_22px_rgba(245,158,11,0.25)] cursor-pointer transition-transform active:scale-95"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>新遊戲</span>
                </button>
              </>
            ) : (
              <button
                data-start="true"
                onClick={onStart}
                className="h-12 px-8 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 hover:brightness-105 text-slate-950 font-black text-base tracking-wide flex items-center gap-2.5 shadow-[0_10px_28px_rgba(245,158,11,0.3)] cursor-pointer transition-transform active:scale-95"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>進入布袋鎮（單人模式）</span>
              </button>
            )}

            <button
              type="button"
              data-save-manager="true"
              onClick={() => setShowSaveManager(true)}
              className={`h-12 px-4 rounded-xl bg-[#0b111c]/95 hover:bg-slate-800 border text-sm font-bold flex items-center gap-2 cursor-pointer ${
                cloudUser
                  ? 'border-sky-400/50 text-sky-200'
                  : 'border-white/15 text-slate-200'
              }`}
            >
              {cloudUser ? (
                <Cloud className="w-4 h-4 text-sky-400" />
              ) : (
                <HardDrive className="w-4 h-4 text-emerald-400" />
              )}
              <span>
                {cloudUser
                  ? `雲端存檔 (${saveSlots.length})`
                  : saveSlots.length > 0
                    ? `存檔紀錄 (${saveSlots.length})`
                    : '雲端 / 存檔'}
              </span>
            </button>

            <button
              onClick={() =>
                onSelectTimeOfDay(
                  timeOfDay === 'sunset' ? 'noon' : timeOfDay === 'noon' ? 'night' : 'sunset'
                )
              }
              className="h-12 px-4 rounded-xl bg-[#0b111c]/95 hover:bg-slate-800 border border-white/15 text-slate-200 text-sm font-medium flex items-center gap-2 cursor-pointer"
            >
              <Sun className="w-4 h-4 text-amber-400" />
              <span>切換天色</span>
            </button>
          </div>
        </div>

        {/* Immediately Visible Update Changelog Panel */}
        <aside className="w-full lg:w-[370px] shrink-0 rounded-2xl border border-amber-400/30 bg-[#0b111c]/92 p-4 shadow-2xl text-slate-100">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-black tracking-wide text-white">更新日誌 · Update Log</h2>
            </div>
            <span className="text-[11px] font-bold text-amber-300">{CHANGELOG_ENTRIES[0].version}</span>
          </div>

          <div className="mt-3 space-y-3 max-h-[260px] lg:max-h-[340px] overflow-y-auto pr-1">
            {(showOlderLogs ? CHANGELOG_ENTRIES : [CHANGELOG_ENTRIES[0]]).map((entry) => (
              <div key={entry.version} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-300">{entry.version}</span>
                  <span className="text-[11px] text-slate-400">{entry.date}</span>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-200 leading-relaxed">
                  {entry.items.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-sm bg-amber-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowOlderLogs((v) => !v)}
            className="mt-3 flex w-full items-center justify-center gap-1 rounded-lg border border-white/10 bg-slate-900/80 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            {showOlderLogs ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>收起舊版紀錄</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>查看 v3.12 ~ v3.2 歷史更新</span>
              </>
            )}
          </button>
        </aside>
      </div>

      {/* Single Flat Control-Hint Line */}
      <div className="text-xs text-slate-300 tracking-wide">
        {platform === 'desktop'
          ? 'WASD 駕駛移動 · V 高空切主角 · Tab/Q 工具輪 · R 車載電台 · F5 快速存檔 · L 多人連線 · F 上下車/偷車 · E 互動/拍照 · M 地圖'
          : '左下虛擬搖桿轉向 · 右下油門/煞車/氮氣加速 · 上方選單可保存進度、切換工具輪、電台、多人連線與地圖'}
      </div>

      {/* Save Slots & Google Cloud Sync Modal */}
      {showSaveManager && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060911]/88 p-4">
          <div className="w-full max-w-lg bg-[#0f172a] border border-white/15 rounded-2xl p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
              <div>
                <div className="text-[11px] font-bold tracking-wider text-amber-400 uppercase">
                  SAVE DATA · 存檔管理
                </div>
                <h2 className="text-lg font-black text-white mt-0.5">本機與 Google 雲端進度</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowSaveManager(false)}
                aria-label="關閉存檔管理"
                className="h-9 w-9 rounded-lg bg-[#080c14] hover:bg-slate-800 border border-white/15 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <SaveSlotsPanel
              mode="title"
              saveSlots={saveSlots}
              cloudUser={cloudUser}
              cloudSyncing={cloudSyncing}
              authError={authError}
              onLoadSlot={(slotId) => {
                setShowSaveManager(false);
                onLoadSlot(slotId);
              }}
              onDeleteSlot={onDeleteSlot}
              onSignInGoogle={onSignInGoogle}
              onSignOutGoogle={onSignOutGoogle}
            />
          </div>
        </div>
      )}
    </div>
  );
};
