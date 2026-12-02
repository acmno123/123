import React, { useCallback, useEffect, useState } from 'react';
import {
  CarFront,
  Check,
  DoorOpen,
  Hash,
  Loader2,
  LogOut,
  Navigation,
  PlusCircle,
  RefreshCw,
  Send,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { MpChatMessage, RemotePlayerHud } from '../types/game';

interface ActiveRoomInfo {
  room: string;
  count: number;
}

interface MultiplayerModalProps {
  connected: boolean;
  connecting: boolean;
  room: string;
  playerName: string;
  playerX: number;
  playerZ: number;
  players: RemotePlayerHud[];
  chat: MpChatMessage[];
  onRename: (name: string) => void;
  onCreateRoom: (room: string, name: string) => void;
  onJoinRoom: (room: string, name: string) => void;
  onLeaveRoom: () => void;
  onSendChat: (text: string) => void;
  onTeleportToPlayer: (id: string) => void;
  onClose: () => void;
}

function generateRoomCode(): string {
  const num = Math.floor(100 + Math.random() * 900);
  return `budai-${num}`;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  connected,
  connecting,
  room,
  playerName,
  playerX,
  playerZ,
  players,
  chat,
  onRename,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSendChat,
  onTeleportToPlayer,
  onClose,
}) => {
  const [nameDraft, setNameDraft] = useState(playerName);
  const [createRoomDraft, setCreateRoomDraft] = useState(() => generateRoomCode());
  const [joinRoomDraft, setJoinRoomDraft] = useState('budai-main');
  const [chatDraft, setChatDraft] = useState('');
  const [activeRooms, setActiveRooms] = useState<ActiveRoomInfo[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const fetchRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const resp = await fetch('/api/mp/rooms');
      if (resp.ok) {
        const data = (await resp.json()) as { rooms?: ActiveRoomInfo[] };
        setActiveRooms(Array.isArray(data.rooms) ? data.rooms : []);
      }
    } catch {
      // ignore network fetch failure
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    if (!connected) {
      void fetchRooms();
    }
  }, [connected, fetchRooms]);

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (nameDraft.trim()) onRename(nameDraft.trim());
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = createRoomDraft.trim() || generateRoomCode();
    onCreateRoom(target, nameDraft.trim() || playerName);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (joinRoomDraft.trim()) {
      onJoinRoom(joinRoomDraft.trim(), nameDraft.trim() || playerName);
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatDraft.trim()) return;
    onSendChat(chatDraft.trim());
    setChatDraft('');
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#05080f]/88 p-4 pointer-events-auto">
      <div className="w-full max-w-3xl bg-[#0a101b] border border-sky-400/35 rounded-2xl p-5 sm:p-6 shadow-2xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold">
              {connected ? (
                <span className="text-emerald-400 flex items-center gap-1.5">
                  <Wifi className="w-3.5 h-3.5" />
                  <span>連線中 · 房間「{room}」</span>
                </span>
              ) : connecting ? (
                <span className="text-sky-300 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>正在建立多人連線...</span>
                </span>
              ) : (
                <span className="text-slate-300 flex items-center gap-1.5">
                  <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                  <span>目前為單人探索模式 · 尚未加入多人房間</span>
                </span>
              )}
            </div>
            <h2 className="text-xl font-black text-white mt-1 font-display tracking-wide">
              {connected
                ? `多人連線大廳 · ${players.length + 1} 人在線`
                : '布袋多人連線 · 創建或加入房間'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {connected && (
              <button
                type="button"
                onClick={onLeaveRoom}
                className="h-9 px-3 rounded-lg bg-rose-950/75 hover:bg-rose-900/90 border border-rose-400/45 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>離開房間</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉多人連線視窗"
              className="h-9 w-9 rounded-lg bg-[#080c14] hover:bg-slate-800 border border-white/15 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Single-Player Lobby: Create Room or Join Room */}
        {!connected ? (
          <div className="flex flex-col gap-4">
            {/* Player Name Setup */}
            <div className="bg-[#070b12] border border-white/10 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white">車手代號設定</div>
                  <div className="text-[11px] text-slate-400">進入房間後將顯示於 3D 車頂名牌</div>
                </div>
              </div>
              <form onSubmit={handleRenameSubmit} className="flex items-center gap-1.5 sm:w-64">
                <input
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  maxLength={16}
                  placeholder="輸入線上暱稱"
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#0b111c] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Check className="w-3.5 h-3.5 text-amber-400" />
                  <span>套用</span>
                </button>
              </form>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Create Room Card */}
              <form
                onSubmit={handleCreateSubmit}
                className="bg-[#070b12] border border-amber-400/35 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-wider">
                    <PlusCircle className="w-4 h-4" />
                    <span>建立專屬車聚房間</span>
                  </div>
                  <h3 className="text-base font-black text-white mt-1">創建房間</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    自訂房號並立即建立多人伺服器房間，分享房號給好友就能跨裝置同圖飆車。
                  </p>
                  <div className="mt-3 flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Hash className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={createRoomDraft}
                        onChange={(e) => setCreateRoomDraft(e.target.value)}
                        maxLength={20}
                        placeholder="房間代碼 (例 budai-888)"
                        className="w-full h-10 pl-8 pr-3 rounded-lg bg-[#0b111c] border border-white/15 text-xs text-white font-mono-num placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setCreateRoomDraft(generateRoomCode())}
                      className="h-10 px-3 rounded-lg bg-[#0b111c] hover:bg-slate-800 border border-white/15 text-slate-300 text-xs font-medium cursor-pointer shrink-0"
                    >
                      隨機
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={connecting}
                  className="h-10 w-full rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  {connecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlusCircle className="w-4 h-4" />}
                  <span>創建房間並進入連線</span>
                </button>
              </form>

              {/* Join Room Card + Live Room List */}
              <div className="bg-[#070b12] border border-sky-400/35 rounded-xl p-4 flex flex-col gap-3">
                <form onSubmit={handleJoinSubmit} className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sky-300 text-xs font-bold uppercase tracking-wider">
                      <DoorOpen className="w-4 h-4" />
                      <span>加入好友房間</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void fetchRooms()}
                      className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingRooms ? 'animate-spin' : ''}`} />
                      <span>刷新列表</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 mt-1">
                    <input
                      type="text"
                      value={joinRoomDraft}
                      onChange={(e) => setJoinRoomDraft(e.target.value)}
                      maxLength={20}
                      placeholder="輸入房號加入"
                      className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-[#0b111c] border border-white/15 text-xs text-white font-mono-num placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="submit"
                      disabled={connecting || !joinRoomDraft.trim()}
                      className="h-10 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-black cursor-pointer shrink-0"
                    >
                      加入房間
                    </button>
                  </div>
                </form>

                <div className="border-t border-white/10 pt-2.5 flex-1 flex flex-col">
                  <div className="text-[11px] font-bold text-slate-400 mb-2">
                    目前線上公開房間 ({activeRooms.length})
                  </div>
                  <div className="space-y-1.5 max-h-[140px] overflow-y-auto pr-1">
                    {activeRooms.length === 0 ? (
                      <div className="text-xs text-slate-500 py-5 text-center">
                        目前沒有公開房間，點左側即可創建第一間房間！
                      </div>
                    ) : (
                      activeRooms.map((r) => (
                        <button
                          key={r.room}
                          type="button"
                          onClick={() => onJoinRoom(r.room, nameDraft.trim() || playerName)}
                          className="w-full px-3 py-2 rounded-lg bg-[#0b111c] hover:bg-slate-800 border border-white/10 hover:border-sky-400/50 flex items-center justify-between text-xs cursor-pointer transition-colors"
                        >
                          <span className="font-mono-num font-bold text-sky-300">{r.room}</span>
                          <span className="text-[11px] text-emerald-300 font-mono-num">{r.count} 人在線 · 加入</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Connected Multiplayer Room View */
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <form onSubmit={handleRenameSubmit} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  maxLength={16}
                  placeholder="修改線上暱稱"
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#080c14] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  className="h-9 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>改名</span>
                </button>
              </form>

              <form onSubmit={handleJoinSubmit} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={joinRoomDraft}
                  onChange={(e) => setJoinRoomDraft(e.target.value)}
                  maxLength={20}
                  placeholder="切換其他房間代碼"
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#080c14] border border-white/15 text-xs text-white font-mono-num placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  className="h-9 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black cursor-pointer shrink-0"
                >
                  換房
                </button>
              </form>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-h-0 flex-1">
              <div className="flex flex-col bg-[#080c14] border border-white/10 rounded-xl p-3 min-h-[220px] max-h-[300px]">
                <div className="flex items-center justify-between text-xs font-bold text-slate-300 pb-2 border-b border-white/8">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-sky-400" />
                    <span>同房玩家列表</span>
                  </span>
                  <span className="text-[11px] font-mono-num text-sky-300">房號：{room}</span>
                </div>

                <div className="mt-2 space-y-2 overflow-y-auto flex-1 pr-1">
                  <div className="p-2.5 rounded-lg bg-[#0f172a] border border-amber-400/30 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-amber-300 truncate">{playerName} (你)</div>
                      <div className="text-[11px] text-slate-400 font-mono-num">
                        房間 {room} · 即時位置同步中
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-emerald-400 shrink-0">本機</span>
                  </div>

                  {players.length === 0 ? (
                    <div className="text-xs text-slate-400 py-6 text-center leading-relaxed">
                      目前房間內還沒有其他車手。
                      <br />
                      將房號「<strong className="text-sky-300 font-mono-num">{room}</strong>」傳給朋友即可即時同圖會合！
                    </div>
                  ) : (
                    players.map((p) => {
                      const dist = Math.round(Math.hypot(p.x - playerX, p.z - playerZ));
                      return (
                        <div
                          key={p.id}
                          className="p-2.5 rounded-lg bg-[#0b111c] border border-white/10 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                              <span className="truncate">{p.name}</span>
                              <span className="text-[10px] text-sky-300 shrink-0">
                                ({p.protagonist === 'ahhai' ? '阿海' : '小嵐'})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 truncate">
                              <span>{p.district}</span>
                              <span>·</span>
                              <span className="font-mono-num">{dist}m</span>
                              {p.inVehicle && (
                                <span className="text-amber-300 flex items-center gap-0.5">
                                  <CarFront className="w-3 h-3" />
                                  {p.vehicleName || '駕車'}
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onTeleportToPlayer(p.id);
                              onClose();
                            }}
                            className="h-8 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-sky-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Navigation className="w-3 h-3" />
                            <span>會合</span>
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex flex-col bg-[#080c14] border border-white/10 rounded-xl p-3 min-h-[220px] max-h-[300px]">
                <div className="text-xs font-bold text-slate-300 pb-2 border-b border-white/8">
                  隊友即時聊天頻道
                </div>

                <div className="mt-2 space-y-1.5 overflow-y-auto flex-1 pr-1 text-xs">
                  {chat.length === 0 ? (
                    <div className="text-slate-500 py-8 text-center">尚未有聊天訊息，發句話打招呼吧！</div>
                  ) : (
                    chat.map((c) => (
                      <div key={c.id} className="leading-relaxed break-words">
                        <span className="font-bold text-sky-300">{c.senderName}：</span>
                        <span className="text-slate-200">{c.text}</span>
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={handleChatSubmit}
                  className="mt-2 flex items-center gap-1.5 pt-2 border-t border-white/8"
                >
                  <input
                    type="text"
                    value={chatDraft}
                    onChange={(e) => setChatDraft(e.target.value)}
                    maxLength={120}
                    placeholder="輸入房間聊天訊息..."
                    className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#0b111c] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="submit"
                    disabled={!chatDraft.trim()}
                    className="h-9 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>送出</span>
                  </button>
                </form>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
