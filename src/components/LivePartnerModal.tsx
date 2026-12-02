import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, Radio, Send, Volume2 } from 'lucide-react';

interface LivePartnerModalProps {
  district: string;
  storyTitle: string;
  onClose: () => void;
}

function pcmFloat32ToBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToPcmFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export const LivePartnerModal: React.FC<LivePartnerModalProps> = ({
  district,
  storyTitle,
  onClose,
}) => {
  const [status, setStatus] = useState<'connecting' | 'ready' | 'fallback'>('connecting');
  const [micActive, setMicActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [textInput, setTextInput] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [partnerReply, setPartnerReply] = useState<string | null>(null);
  const [textSending, setTextSending] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const micActiveRef = useRef(false);

  const stopPlaybackQueue = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore stopped source
      }
    }
    activeSourcesRef.current = [];
    nextStartTimeRef.current = 0;
    setSpeaking(false);
  };

  const stopMicCapture = () => {
    micActiveRef.current = false;
    setMicActive(false);
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    try {
      sourceNodeRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;
    sourceNodeRef.current = null;

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (inputCtxRef.current && inputCtxRef.current.state !== 'closed') {
      void inputCtxRef.current.close();
    }
    inputCtxRef.current = null;
  };

  const playPcmChunk = (base64Audio: string) => {
    let outCtx = outputCtxRef.current;
    if (!outCtx || outCtx.state === 'closed') {
      outCtx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = outCtx;
    }
    if (outCtx.state === 'suspended') {
      void outCtx.resume();
    }

    const pcm = base64ToPcmFloat32(base64Audio);
    if (pcm.length === 0) return;

    const buffer = outCtx.createBuffer(1, pcm.length, 24000);
    buffer.getChannelData(0).set(pcm);

    const src = outCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(outCtx.destination);

    const now = outCtx.currentTime;
    const startTime = Math.max(now + 0.02, nextStartTimeRef.current);
    nextStartTimeRef.current = startTime + buffer.duration;

    activeSourcesRef.current.push(src);
    setSpeaking(true);

    src.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== src);
      if (activeSourcesRef.current.length === 0) {
        setSpeaking(false);
      }
    };

    src.start(startTime);
  };

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${protocol}://${window.location.host}/live`);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          ready?: boolean;
          audio?: string;
          interrupted?: boolean;
          error?: string;
        };
        if (msg.ready) {
          setStatus('ready');
          setErrorMsg(null);
        }
        if (msg.error) {
          setStatus('fallback');
          setErrorMsg(`語音串流降級為加密文字無線電：${msg.error}`);
        }
        if (msg.interrupted) {
          stopPlaybackQueue();
        }
        if (msg.audio) {
          playPcmChunk(msg.audio);
        }
      } catch {
        // ignore malformed packets
      }
    };

    ws.onerror = () => {
      setStatus('fallback');
      setErrorMsg('即時語音連線繁忙，已自動切換為加密文字戰術無線電模式。');
    };

    ws.onclose = () => {
      stopMicCapture();
      stopPlaybackQueue();
    };

    return () => {
      stopMicCapture();
      stopPlaybackQueue();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (outputCtxRef.current && outputCtxRef.current.state !== 'closed') {
        void outputCtxRef.current.close();
      }
      outputCtxRef.current = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
      wsRef.current = null;
    };
  }, []);

  const toggleMicrophone = async () => {
    if (micActiveRef.current) {
      stopMicCapture();
      return;
    }
    if (status !== 'ready') return;

    try {
      setErrorMsg(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inputCtx;
      if (inputCtx.state === 'suspended') {
        await inputCtx.resume();
      }

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      sourceNodeRef.current = source;
      processorRef.current = processor;

      micActiveRef.current = true;
      setMicActive(true);

      processor.onaudioprocess = (e) => {
        if (!micActiveRef.current) return;
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const base64 = pcmFloat32ToBase64(e.inputBuffer.getChannelData(0));
        ws.send(JSON.stringify({ audio: base64 }));
      };

      source.connect(processor);
      processor.connect(inputCtx.destination);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : '無法存取麥克風，請確認瀏覽器權限。');
      stopMicCapture();
    }
  };

  const speakChineseFallback = (text: string) => {
    if (!ttsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = 'zh-TW';
      utt.rate = 1.05;
      window.speechSynthesis.speak(utt);
    } catch {
      // ignore unsupported TTS
    }
  };

  const sendBriefingText = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    setTextInput('');

    const ws = wsRef.current;
    if (status === 'ready' && ws && ws.readyState === WebSocket.OPEN) {
      if (!outputCtxRef.current || outputCtxRef.current.state === 'closed') {
        outputCtxRef.current = new AudioContext({ sampleRate: 24000 });
      }
      if (outputCtxRef.current.state === 'suspended') {
        void outputCtxRef.current.resume();
      }
      ws.send(JSON.stringify({ text: trimmed }));
      return;
    }

    // Text briefing HTTP fallback via /api/partner-briefing
    setTextSending(true);
    try {
      const resp = await fetch('/api/partner-briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmed, district, storyTitle }),
      });
      const data = (await resp.json()) as { text?: string; error?: string };
      if (resp.ok && data.text) {
        setPartnerReply(data.text);
        speakChineseFallback(data.text);
      } else {
        const localFallback = `收到！我目前監控著「${district}」周邊路況，保持車距並注意台61線高架閘道出口！`;
        setPartnerReply(localFallback);
        speakChineseFallback(localFallback);
      }
    } catch {
      const localFallback = `收到！我在「${district}」高地幫你盯緊警方動向，推進「${storyTitle}」時保持全速！`;
      setPartnerReply(localFallback);
      speakChineseFallback(localFallback);
    } finally {
      setTextSending(false);
    }
  };

  const handleClose = () => {
    stopMicCapture();
    stopPlaybackQueue();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/88 p-4 pointer-events-auto">
      <div className="w-full max-w-md bg-[#0f172a] border border-sky-400/35 rounded-2xl p-5 shadow-2xl flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-500/20 border border-sky-400/50 flex items-center justify-center text-sky-300 font-black text-sm shrink-0">
              小嵐
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-sky-400">
                <Radio className="w-3.5 h-3.5" />
                <span>海港加密無線電頻道</span>
              </div>
              <h3 className="text-base font-black text-white mt-0.5">搭檔語音通話 · 小嵐</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="h-9 px-3 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            <span>掛斷</span>
          </button>
        </div>

        <div className="bg-[#080c14] border border-white/10 rounded-xl p-3 flex flex-col gap-1.5 text-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span>目前區域</span>
            <span className="text-white font-bold">{district}</span>
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <span>主線章節</span>
            <span className="text-amber-300 font-bold truncate max-w-[230px]">{storyTitle}</span>
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <span>連線狀態</span>
            <span
              className={`font-bold ${
                status === 'ready'
                  ? 'text-emerald-400'
                  : status === 'fallback'
                    ? 'text-sky-300'
                    : 'text-amber-300'
              }`}
            >
              {status === 'ready'
                ? speaking
                  ? '小嵐語音回覆中'
                  : micActive
                    ? '麥克風即時收音中'
                    : '即時語音頻道就緒'
                : status === 'fallback'
                  ? '文字無線電備援就緒'
                  : '正在建立無線電頻道...'}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-lg bg-sky-950/60 border border-sky-400/35 text-xs text-sky-200">
            {errorMsg}
          </div>
        )}

        {partnerReply && (
          <div className="p-3 rounded-xl bg-[#080c14] border border-rose-400/40 text-xs text-slate-100 leading-relaxed">
            <div className="text-rose-300 font-bold mb-1">小嵐無線電回報：</div>
            <div>「{partnerReply}」</div>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={status !== 'ready'}
            onClick={() => void toggleMicrophone()}
            className={`flex-1 h-12 rounded-xl font-black text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50 ${
              micActive
                ? 'bg-rose-600 hover:bg-rose-500 text-white border border-rose-300/60'
                : 'bg-sky-500 hover:bg-sky-400 text-slate-950 border border-sky-200/60'
            }`}
          >
            {micActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{micActive ? '關閉麥克風' : '開啟語音通話'}</span>
          </button>

          <button
            type="button"
            disabled={textSending}
            onClick={() =>
              void sendBriefingText(
                `小嵐，我現在在「${district}」，主線進度是「${storyTitle}」，報告現場路況和任務提示！`
              )
            }
            className="h-12 px-3.5 rounded-xl bg-[#080c14] hover:bg-slate-800 border border-amber-400/40 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Volume2 className="w-4 h-4" />
            <span>{textSending ? '傳送中' : '戰術簡報'}</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendBriefingText(textInput);
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            disabled={textSending}
            placeholder="輸入無線電訊息呼叫小嵐..."
            className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#080c14] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
          />
          <button
            type="submit"
            disabled={textSending || !textInput.trim()}
            className="h-9 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>傳送</span>
          </button>
        </form>

        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>支援 Live 語音串流與文字無線電雙模式</span>
          <button
            type="button"
            onClick={() => setTtsEnabled((v) => !v)}
            className="text-sky-300 hover:underline cursor-pointer"
          >
            備援語音朗讀：{ttsEnabled ? '開' : '關'}
          </button>
        </div>
      </div>
    </div>
  );
};
