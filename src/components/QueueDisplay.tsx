import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { VolumeX, Maximize, Minimize } from 'lucide-react';
import { cn } from '../lib/utils';
import { apiFetch } from '../lib/apiClient';
import { readQueueKey } from './QueueManager';

interface QueueItem {
  id?: string;
  queue: string;
  counter: number;
  time: number;
}

interface QueueDisplayProps {
  onClose?: () => void;
}

export const QueueDisplay: React.FC<QueueDisplayProps> = ({ onClose }) => {
  const [queueList, setQueueList] = useState<QueueItem[]>([]);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const lastCalledRef = useRef<string>("");

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.error(`Error attempting to enable full-screen mode: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  useEffect(() => {
    // ดึงรายการคิวล่าสุดจาก API ทุก 2 วินาที (หน้าจอ TV)
    let active = true;
    const load = async () => {
      try {
        const key = readQueueKey();
        const res = await apiFetch<{ data: QueueItem[] }>('/api/queue', key ? { headers: { 'x-queue-key': key } } : {});
        if (active) setQueueList(res?.data || []);
      } catch (error) {
        console.error("Queue poll error in QueueDisplay:", error);
      }
    };
    load();
    const timer = setInterval(load, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (queueList.length > 0) {
      const latest = queueList[0];
      const currentCall = `${latest.queue}-${latest.counter}-${latest.time}`;
      
      if (currentCall !== lastCalledRef.current) {
        lastCalledRef.current = currentCall;
        if (audioEnabled) {
          speakQueue(latest.queue, latest.counter);
        }
      }
    }
  }, [queueList, audioEnabled]);

  const playDing = () => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = ctx.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(800, ctx.currentTime);
      oscillator.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.2);
    } catch (e) {
      console.warn('AudioContext failed', e);
    }
  };

  const speakQueue = (queue: string, counter: number) => {
    const textTH = `เชิญหมายเลข ${queue} ที่เซลล์แกลเลอรีค่ะ`; // Changed to female polite particle as Thai female voices are more common/natural in many systems
    const textEN = `Queue number ${queue}, please wait at the sale gallery`;
    
    const speakOnce = (text: string, lang: string, delay: number) => {
      setTimeout(() => {
        const speech = new SpeechSynthesisUtterance(text);
        speech.lang = lang;
        speech.rate = 0.95;
        speech.pitch = 1.0;
        speech.volume = 1.0;

        const voices = window.speechSynthesis.getVoices();
        let voice;
        
        if (lang.startsWith('th')) {
          // Standard Thai voice names: Kanya (Apple), Narisa (Google), Premwadee
          voice = voices.find(v => v.lang.includes("th") && (v.name.includes("Narisa") || v.name.includes("Kanya") || v.name.includes("Google"))) || 
                  voices.find(v => v.lang.toLowerCase().includes("th"));
        } else {
          // Prefer English voices
          voice = voices.find(v => 
            v.lang.includes("en") && 
            (v.name.includes("Female") || v.name.includes("Samantha") || v.name.includes("Google US English"))
          ) || voices.find(v => v.lang.includes("en"));
        }

        if (voice) speech.voice = voice;
        window.speechSynthesis.speak(speech);
      }, delay);
    };

    playDing();
    // Thai-English-Thai sequence for better coverage
    speakOnce(textTH, "th-TH", 800);
    speakOnce(textEN, "en-US", 4500);
    speakOnce(textTH, "th-TH", 8500);
  };

  const enableAudio = () => {
    if (!audioEnabled) {
      const speech = new SpeechSynthesisUtterance("");
      window.speechSynthesis.speak(speech);
      setAudioEnabled(true);
      console.log("Audio Enabled for Queue Display");
    }
  };

  return (
    <div 
      className="fixed inset-0 bg-[#0f172a] text-white flex flex-col p-8 overflow-hidden font-display"
    >
      {!audioEnabled && (
        <button 
          onClick={enableAudio}
          className="fixed top-8 right-8 z-[100] bg-[#c9a84c] text-black px-6 py-3 rounded-2xl font-black uppercase text-sm flex items-center gap-3 animate-bounce shadow-2xl"
        >
          <VolumeX size={20} />
          Click to Enable Sound
        </button>
      )}

      <button 
        onClick={toggleFullscreen}
        className="fixed bottom-8 right-8 z-[100] bg-white/10 hover:bg-white/20 backdrop-blur-sm text-white/50 hover:text-white p-4 rounded-2xl transition-all shadow-xl border border-white/5"
        title="Toggle Fullscreen"
      >
        {isFullscreen ? <Minimize size={24} /> : <Maximize size={24} />}
      </button>

      <header className="flex items-center justify-between mb-8 shrink-0 border-b border-white/10 pb-8">
        <div className="flex flex-col">
          <h1 className="text-5xl font-black uppercase tracking-tighter text-[#c9a84c]">CHAITHANIN</h1>
          <p className="text-xl font-bold text-slate-400 tracking-[0.3em] uppercase">Live Queue Monitor</p>
        </div>

        {/* Brand Logos */}
        <div className="flex items-center gap-12 border-l border-white/10 pl-12 lg:ml-12">
          <img 
            src="/favicon.jpg" 
            alt="CHAITHANIN" 
            className="h-12 w-auto object-contain invert hue-rotate-180 mix-blend-screen" 
            referrerPolicy="no-referrer" 
          />
          <div className="h-8 w-px bg-white/10" />
          <img 
            src="/LOVE.jpg" 
            alt="LOVEIT" 
            className="h-12 w-auto object-contain invert hue-rotate-180 mix-blend-screen" 
            referrerPolicy="no-referrer" 
          />
          <div className="h-8 w-px bg-white/10" />
          <img 
            src="/LUMI.png" 
            alt="LUMINA" 
            className="h-12 w-auto object-contain" 
            referrerPolicy="no-referrer" 
          />
        </div>

        <div className="flex items-center gap-4">
          {onClose && (
            <button 
              onClick={onClose}
              className="bg-white/10 hover:bg-rose-500 hover:text-white text-white/50 px-6 py-4 rounded-3xl font-black uppercase text-sm transition-all border border-white/5"
            >
              Exit Monitor
            </button>
          )}
          <div className="bg-[#1e293b] px-8 py-4 rounded-3xl border border-white/5 shadow-2xl">
            <div className="text-slate-400 font-bold uppercase text-sm tracking-widest mb-1">Status</div>
            <div className="flex items-center gap-3">
               <div className="w-4 h-4 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_15px_rgba(16,185,129,0.5)]" />
               <span className="text-2xl font-black uppercase tracking-tight">Active</span>
            </div>
          </div>
        </div>
      </header>

      <div className="flex-1 min-h-0 grid grid-cols-1 gap-8 overflow-hidden">
        <AnimatePresence mode="popLayout">
              {queueList.length === 0 ? (
            <motion.div 
              key="empty-queue-display"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex items-center justify-center text-4xl font-bold text-slate-500 italic"
            >
              No queue has been called yet...
            </motion.div>
          ) : (
            <div className="flex gap-8 overflow-hidden h-full" key="queue-content-display">
              {/* Latest Call */}
              <motion.div
                key={`latest-call-${queueList[0].id || 'none'}-${queueList[0].time}`}
                initial={{ x: -100, opacity: 0, scale: 0.8 }}
                animate={{ x: 0, opacity: 1, scale: 1 }}
                className="flex-1 bg-[#1e293b] rounded-[4rem] border-[4px] border-[#c9a84c] flex flex-col items-center justify-center p-12 shadow-[0_40px_100px_rgba(201,168,76,0.15)] relative overflow-hidden h-full min-h-0 @container"
              >
                <div className="absolute top-0 left-0 right-0 h-2 bg-[#c9a84c] animate-pulse" />
                <div className="text-[min(5cqh,4cqw)] font-black text-slate-400 uppercase tracking-[0.5em] mb-4 text-center shrink-0">Now Calling</div>
                <div className="flex-1 w-full flex items-center justify-center overflow-hidden min-h-0 py-8">
                  <div 
                    className={cn(
                      "font-black text-white leading-none drop-shadow-[0_10px_30px_rgba(0,0,0,0.5)] text-center break-all",
                      queueList[0].queue.length <= 2 ? "text-[min(45cqh,45cqw)]" :
                      queueList[0].queue.length <= 4 ? "text-[min(35cqh,35cqw)]" :
                      queueList[0].queue.length <= 6 ? "text-[min(25cqh,25cqw)]" :
                      "text-[min(18cqh,18cqw)]"
                    )}
                  >
                    {queueList[0].queue}
                  </div>
                </div>
                <div className="flex flex-col items-center gap-4 mt-auto shrink-0 w-full">
                  <div className="h-1.5 w-32 bg-slate-700/50 rounded-full" />
                  <div className="text-[min(8cqh,6cqw)] font-black text-[#c9a84c] uppercase tracking-tight text-center w-full truncate">
                    Waiting at Sale Gallery
                  </div>
                </div>
              </motion.div>

              {/* History */}
              <div className="w-[450px] flex flex-col gap-6 shrink-0" key="queue-history-container">
                <div className="text-2xl font-black uppercase tracking-[0.3em] text-slate-500 mb-2 pl-4">History</div>
                {queueList.slice(1, 5).map((item, idx) => (
                  <motion.div
                    key={`queue-history-item-${item.id || 't' + item.time}-${idx}`}
                    initial={{ x: 50, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    transition={{ delay: idx * 0.1 }}
                    className="bg-[#1e293b]/50 border border-white/5 p-6 rounded-[2.5rem] flex items-center justify-between shadow-xl"
                  >
                    <div>
                      <div className="text-sm font-black text-slate-500 uppercase tracking-widest mb-1">Queue</div>
                      <div className="text-5xl font-black text-white leading-none">{item.queue}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-black text-slate-500 uppercase tracking-widest mb-1">Status</div>
                      <div className="text-2xl font-black text-[#c9a84c]">Sale Gallery</div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>
          )}
        </AnimatePresence>
      </div>

      <footer className="mt-12 shrink-0 flex items-center justify-between text-slate-400 font-bold uppercase tracking-widest text-sm border-t border-white/10 pt-8">
        <div className="flex items-center gap-8">
           <div className="flex items-center gap-3">
             <div className="w-1.5 h-1.5 bg-slate-400 rounded-full" />
             Property Sales & Resevations
           </div>
           <div className="flex items-center gap-3">
             <div className="w-1.5 h-1.5 bg-slate-400 rounded-full" />
             LOVEIT Projects
           </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-[#c9a84c]">Live Monitor</div>
          <div className="w-2 h-2 bg-[#c9a84c] rounded-full animate-ping" />
        </div>
      </footer>
    </div>
  );
};
