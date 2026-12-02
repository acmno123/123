import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getAiClient(apiVersion?: 'v1beta' | 'v1alpha'): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      baseUrl: 'https://generativelanguage.googleapis.com',
      ...(apiVersion ? { apiVersion } : {}),
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Authoritative Multiplayer Room Registry (/mp WebSocket)
interface MpPlayerState {
  id: string;
  room: string;
  name: string;
  protagonist: 'ahhai' | 'xiaolan';
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  inVehicle: boolean;
  vehicleKind: 'sports' | 'sedan' | 'suv' | 'pickup' | 'police' | 'scooter' | 'boat' | null;
  vehicleColor: number;
  vehicleName: string;
  animState: 'idle' | 'walk' | 'run' | 'drive_car' | 'drive_scooter';
  district: string;
  flashlightOn: boolean;
  updatedAt: number;
}

interface MpChatEntry {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

interface MpClientSession {
  ws: WebSocket;
  id: string;
  room: string;
  lastChatAt: number;
}

const VALID_VEHICLE_KINDS = new Set([
  'sports',
  'sedan',
  'suv',
  'pickup',
  'police',
  'scooter',
  'boat',
]);
const VALID_ANIMS = new Set(['idle', 'walk', 'run', 'drive_car', 'drive_scooter']);

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function sanitizeRoom(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20).toLowerCase();
  return cleaned;
}

function sanitizeName(raw: unknown, fallbackId: string): string {
  if (typeof raw !== 'string') return `玩家-${fallbackId.slice(-4)}`;
  const cleaned = raw.replace(/[\r\n\t<>]/g, '').trim().slice(0, 16);
  return cleaned || `玩家-${fallbackId.slice(-4)}`;
}

function sanitizeDistrict(raw: unknown): string {
  if (typeof raw !== 'string') return '布袋觀光魚市';
  return raw.replace(/[\r\n\t<>]/g, '').trim().slice(0, 32) || '布袋觀光魚市';
}

const NOOP_VITE_CLIENT_SHIM = `
const styleSheets = new Map();
export function updateStyle(id, css) {
  let el = styleSheets.get(id);
  if (!el) {
    el = document.createElement('style');
    el.setAttribute('type', 'text/css');
    el.setAttribute('data-vite-dev-id', id);
    el.textContent = css;
    document.head.appendChild(el);
    styleSheets.set(id, el);
  } else {
    el.textContent = css;
  }
}
export function removeStyle(id) {
  const el = styleSheets.get(id);
  if (el) {
    el.remove();
    styleSheets.delete(id);
  }
}
export function injectQuery(url) {
  return url;
}
export function createHotContext() {
  const hot = {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
  return hot;
}
export class ErrorOverlay {}
`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.post('/api/maps-grounding', async (req, res) => {
    try {
      const body = req.body as {
        query?: string;
        latitude?: number;
        longitude?: number;
      };
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      if (!query || query.length > 300) {
        res.status(400).json({ error: '請輸入有效的查詢內容（最多 300 字）。' });
        return;
      }

      const lat =
        typeof body.latitude === 'number' && Number.isFinite(body.latitude)
          ? body.latitude
          : 23.3775;
      const lng =
        typeof body.longitude === 'number' && Number.isFinite(body.longitude)
          ? body.longitude
          : 120.1558;

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `請以繁體中文回答與嘉義縣布袋鎮及周邊地點相關的真實資訊：${query}`,
        config: {
          tools: [{ googleMaps: {} }],
          toolConfig: {
            retrievalConfig: {
              latLng: {
                latitude: lat,
                longitude: lng,
              },
            },
          },
        },
      });

      const chunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const places: Array<{
        title: string;
        uri: string;
        snippets: string[];
      }> = [];

      for (const chunk of chunks) {
        const mapsChunk = chunk as {
          maps?: {
            uri?: string;
            title?: string;
            placeAnswerSources?: {
              reviewSnippets?: Array<{ content?: string }>;
            };
          };
        };
        if (mapsChunk.maps?.uri) {
          const snippets = (mapsChunk.maps.placeAnswerSources?.reviewSnippets ?? [])
            .map((s) => s.content?.trim() ?? '')
            .filter(Boolean)
            .slice(0, 2);
          places.push({
            title: mapsChunk.maps.title || 'Google 地圖地點',
            uri: mapsChunk.maps.uri,
            snippets,
          });
        }
      }

      res.json({
        text: response.text || '',
        places,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Google Maps 資料查詢失敗';
      console.error('[/api/maps-grounding] error:', message);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/search-grounding', async (req, res) => {
    try {
      const body = req.body as { query?: string };
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      if (!query || query.length > 300) {
        res.status(400).json({ error: '請輸入有效的搜尋問題（最多 300 字）。' });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `請以繁體中文簡潔回答與嘉義縣布袋鎮（學校、歷史、人文、濕地、觀光景點）相關的真實問題：${query}`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const chunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources: Array<{ title: string; uri: string }> = [];
      for (const chunk of chunks) {
        const webChunk = chunk as { web?: { uri?: string; title?: string } };
        if (webChunk.web?.uri) {
          sources.push({
            title: webChunk.web.title || webChunk.web.uri,
            uri: webChunk.web.uri,
          });
        }
      }

      res.json({
        text: response.text || '',
        sources,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '網頁搜尋資料查詢失敗';
      console.error('[/api/search-grounding] error:', message);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/partner-briefing', async (req, res) => {
    try {
      const body = req.body as { message?: string; district?: string; storyTitle?: string };
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 300) : '';
      const district = typeof body.district === 'string' ? body.district.trim().slice(0, 60) : '布袋觀光魚市';
      const storyTitle = typeof body.storyTitle === 'string' ? body.storyTitle.trim().slice(0, 60) : '第 1 章';
      if (!message) {
        res.status(400).json({ error: '請輸入無線電訊息。' });
        return;
      }
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `目前地點：「${district}」，主線進度：「${storyTitle}」。阿海的無線電呼叫：${message}`,
        config: {
          systemInstruction:
            '你是《布袋風雲》女主角「小嵐 (Xiao-Lan)」，正在透過無線電和搭檔阿海通話。請用簡短俐落的台灣繁體中文（2~3 句）給出現實布袋/北門路況或戰術建議。',
        },
      });
      res.json({ text: response.text || '收到，我這邊監控著港區路況，注意安全！' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '無線電文字回覆失敗';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/mp/rooms', (_req, res) => {
    const rooms = Array.from(mpRooms.entries())
      .map(([room, data]) => ({
        room,
        playerCount: data.sessions.size,
      }))
      .filter((r) => r.playerCount > 0)
      .sort((a, b) => b.playerCount - a.playerCount)
      .slice(0, 20);
    res.json({ rooms });
  });

  const server = http.createServer(app);

  if (!isProduction) {
    // Serve a WebSocket-free /@vite/client shim so browser never attempts failing HMR WS connections.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(NOOP_VITE_CLIENT_SHIM);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const liveWss = new WebSocketServer({ noServer: true });
  const mpWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(
        request.url || '/',
        `http://${request.headers.host || 'localhost'}`
      );
      if (reqUrl.pathname === '/live') {
        liveWss.handleUpgrade(request, socket, head, (ws) => {
          liveWss.emit('connection', ws, request);
        });
      } else if (reqUrl.pathname === '/mp') {
        mpWss.handleUpgrade(request, socket, head, (ws) => {
          mpWss.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

  // --- 1. Gemini Live Voice Partner (/live) ---
  liveWss.on('connection', async (clientWs) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isClosed = false;

    const cleanup = () => {
      if (isClosed) return;
      isClosed = true;
      try {
        liveSession?.close();
      } catch {
        // ignore close errors
      }
      liveSession = null;
    };

    try {
      // Explicit v1beta + no trailing slash prevents SDK v1 //ws/... 404 error
      const ai = getAiClient('v1beta');
      liveSession = await ai.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Zephyr' },
            },
          },
          systemInstruction:
            '你是《布袋風雲：海岸線行動》中的女主角「小嵐 (Xiao-Lan)」，正在透過海港加密無線電與搭檔阿海即時語音通話。你熟悉嘉義縣布袋鎮的觀光魚市、高跟鞋教堂、過溝、好美里、洲南鹽場、台南北門井仔腳鹽田、布袋 11 所學校與台61線。請以自然、俐落、有默契的台灣繁體中文口語回答，每次回覆保持簡短有行動感。',
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;
            for (const part of message.serverContent?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (message.serverContent?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
          },
          onerror: (err: unknown) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              const msg = err instanceof Error ? err.message : '語音無線電連線中斷';
              clientWs.send(JSON.stringify({ error: msg }));
            }
          },
          onclose: () => {
            cleanup();
          },
        },
      });

      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ ready: true }));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '無法建立小嵐即時語音連線';
      console.error('[/live] connect error:', msg);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ error: msg }));
      }
      cleanup();
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession || isClosed) return;
      try {
        const parsed = JSON.parse(raw.toString()) as { audio?: string; text?: string };
        if (typeof parsed.audio === 'string' && parsed.audio.length > 0) {
          liveSession.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (typeof parsed.text === 'string' && parsed.text.trim().length > 0) {
          liveSession.sendRealtimeInput({
            text: parsed.text.trim().slice(0, 400),
          });
        }
      } catch (err: unknown) {
        console.error('[/live] message error:', err);
      }
    });

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);
  });

  // --- 2. Authoritative Real-Time Multiplayer Server (/mp) ---
  const mpRooms = new Map<
    string,
    {
      sessions: Map<string, MpClientSession>;
      players: Map<string, MpPlayerState>;
      chat: MpChatEntry[];
    }
  >();

  let nextMpSeq = 1;

  function getOrCreateRoom(roomId: string) {
    let room = mpRooms.get(roomId);
    if (!room) {
      room = {
        sessions: new Map(),
        players: new Map(),
        chat: [],
      };
      mpRooms.set(roomId, room);
    }
    return room;
  }

  function broadcastRoom(roomId: string, payload: unknown, excludeId?: string) {
    const room = mpRooms.get(roomId);
    if (!room) return;
    const raw = JSON.stringify(payload);
    for (const [sid, session] of room.sessions.entries()) {
      if (sid === excludeId) continue;
      if (session.ws.readyState === WebSocket.OPEN) {
        session.ws.send(raw);
      }
    }
  }

  function removeSessionFromRoom(session: MpClientSession) {
    if (!session.room) return;
    const room = mpRooms.get(session.room);
    if (!room) {
      session.room = '';
      return;
    }
    room.sessions.delete(session.id);
    room.players.delete(session.id);
    broadcastRoom(session.room, {
      type: 'mp:player_left',
      id: session.id,
    });
    if (room.sessions.size === 0) {
      mpRooms.delete(session.room);
    }
    session.room = '';
  }

  mpWss.on('connection', (ws) => {
    const clientId = `p${Date.now().toString(36)}_${nextMpSeq++}`;
    const session: MpClientSession = {
      ws,
      id: clientId,
      room: '',
      lastChatAt: 0,
    };

    const joinRoom = (targetRoomRaw: unknown, rawName: unknown, createIfMissing = false) => {
      let targetRoom = sanitizeRoom(targetRoomRaw);
      if (!targetRoom) {
        if (!createIfMissing) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'mp:error', error: '請輸入有效的房間代碼' }));
          }
          return;
        }
        targetRoom = `budai-${Math.random().toString(36).slice(2, 6)}`;
      }

      if (session.room && session.room !== targetRoom) {
        removeSessionFromRoom(session);
      }
      const room = getOrCreateRoom(targetRoom);
      if (room.sessions.size >= 32 && !room.sessions.has(clientId)) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'mp:error', error: '此連線房間已滿（上限 32 人）' }));
        }
        return;
      }

      session.room = targetRoom;
      room.sessions.set(clientId, session);

      const playerName = sanitizeName(rawName, clientId);
      const initialState: MpPlayerState = {
        id: clientId,
        room: targetRoom,
        name: playerName,
        protagonist: 'ahhai',
        x: -92,
        y: 0,
        z: 16,
        yaw: Math.PI,
        speed: 0,
        inVehicle: false,
        vehicleKind: null,
        vehicleColor: 0x111827,
        vehicleName: '步行探索',
        animState: 'idle',
        district: '布袋觀光魚市',
        flashlightOn: false,
        updatedAt: Date.now(),
      };
      room.players.set(clientId, initialState);

      const others = Array.from(room.players.values()).filter((p) => p.id !== clientId);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'mp:welcome',
            clientId,
            room: targetRoom,
            playerName,
            players: others,
            chat: room.chat.slice(-24),
          })
        );
      }
      broadcastRoom(
        targetRoom,
        { type: 'mp:player_joined', player: initialState },
        clientId
      );
    };

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          room?: string;
          name?: string;
          text?: string;
          state?: Partial<MpPlayerState>;
        };

        if (msg.type === 'mp:create') {
          joinRoom(msg.room, msg.name, true);
          return;
        }
        if (msg.type === 'mp:join') {
          joinRoom(msg.room, msg.name, true);
          return;
        }
        if (msg.type === 'mp:leave') {
          removeSessionFromRoom(session);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'mp:left' }));
          }
          return;
        }

        if (!session.room) return;
        const room = mpRooms.get(session.room);
        if (!room) return;
        const player = room.players.get(clientId);
        if (!player) return;

        if (msg.type === 'mp:rename') {
          player.name = sanitizeName(msg.name, clientId);
          player.updatedAt = Date.now();
          broadcastRoom(session.room, { type: 'mp:player_joined', player }, clientId);
          return;
        }

        if (msg.type === 'mp:state' && msg.state) {
          const s = msg.state;
          if (s.name) player.name = sanitizeName(s.name, clientId);
          player.protagonist = s.protagonist === 'xiaolan' ? 'xiaolan' : 'ahhai';
          player.x = clampNum(s.x, -2650, 4300, player.x);
          player.y = clampNum(s.y, -5, 85, player.y);
          player.z = clampNum(s.z, -4500, 13500, player.z);
          player.yaw = clampNum(s.yaw, -Math.PI * 4, Math.PI * 4, player.yaw);
          player.speed = clampNum(s.speed, -90, 110, 0);
          player.inVehicle = Boolean(s.inVehicle);
          player.vehicleKind =
            s.vehicleKind && VALID_VEHICLE_KINDS.has(s.vehicleKind)
              ? s.vehicleKind
              : null;
          player.vehicleColor =
            typeof s.vehicleColor === 'number' && Number.isFinite(s.vehicleColor)
              ? Math.max(0, Math.min(0xffffff, Math.floor(s.vehicleColor)))
              : player.vehicleColor;
          player.vehicleName =
            typeof s.vehicleName === 'string'
              ? s.vehicleName.replace(/[\r\n\t<>]/g, '').slice(0, 24)
              : '車輛';
          player.animState =
            s.animState && VALID_ANIMS.has(s.animState) ? s.animState : 'idle';
          player.district = sanitizeDistrict(s.district);
          player.flashlightOn = Boolean(s.flashlightOn);
          player.updatedAt = Date.now();
          return;
        }

        if (msg.type === 'mp:chat') {
          const now = Date.now();
          if (now - session.lastChatAt < 450) return;
          session.lastChatAt = now;
          const text = typeof msg.text === 'string' ? msg.text.replace(/[\r\n<>]/g, '').trim().slice(0, 120) : '';
          if (!text) return;
          const entry: MpChatEntry = {
            id: `c_${now}_${Math.floor(Math.random() * 10000)}`,
            senderId: clientId,
            senderName: player.name,
            text,
            timestamp: now,
          };
          room.chat.push(entry);
          if (room.chat.length > 40) room.chat.shift();
          broadcastRoom(session.room, { type: 'mp:chat', entry });
        }
      } catch {
        // Ignore malformed packets safely
      }
    });

    ws.on('close', () => removeSessionFromRoom(session));
    ws.on('error', () => removeSessionFromRoom(session));
  });

  // 16Hz authoritative room state relay for connected multiplayer rooms
  setInterval(() => {
    const now = Date.now();
    for (const [roomId, room] of mpRooms.entries()) {
      if (room.sessions.size < 2) continue;
      // Prune stale sockets cleanly
      for (const [sid, session] of room.sessions.entries()) {
        if (session.ws.readyState !== WebSocket.OPEN) {
          removeSessionFromRoom(session);
        }
      }
      const list = Array.from(room.players.values());
      for (const [sid, session] of room.sessions.entries()) {
        if (session.ws.readyState !== WebSocket.OPEN) continue;
        const others = list.filter((p) => p.id !== sid && now - p.updatedAt < 25000);
        session.ws.send(JSON.stringify({ type: 'mp:state_batch', players: others }));
      }
    }
  }, 62);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Budai Coast server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
