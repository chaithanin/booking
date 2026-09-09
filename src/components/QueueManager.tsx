import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Users, Trash2, Volume2, Plus, Hash, ExternalLink, Key } from 'lucide-react';
import { cn } from '../lib/utils';
import { apiFetch } from '../lib/apiClient';

interface QueueItem {
  id?: string;
  queue: string;
  counter: number;
  time: number;
}

/** รหัสคิวที่จำไว้ในเครื่อง (จอ TV ใช้อ่านคิวโดยไม่ต้องล็อกอิน) */
export const readQueueKey = (): string => {
  try { return localStorage.getItem('queue_key') || ''; } catch { return ''; }
};

export const QueueManager: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);
  const [queues, setQueues] = useState<string[]>(['', '', '', '', '']);
  const [history, setHistory] = useState<QueueItem[]>([]);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [queueKey, setQueueKey] = useState(readQueueKey);

  useEffect(() => {
    // ดึงรายการคิวล่าสุดจาก API ทุก 2 วินาที
    let active = true;
    const load = async () => {
      try {
        const key = queueKey || readQueueKey();
        const res = await apiFetch<{ data: QueueItem[] }>('/api/queue', key ? { headers: { 'x-queue-key': key } } : {});
        if (active) setHistory(res?.data || []);
      } catch (e) {
        console.warn('queue poll failed', e);
      }
    };
    load();
    const timer = setInterval(load, 2000);

    // Auto-enable audio on first click anywhere in the app
    const enableAudio = () => setAudioEnabled(true);
    document.addEventListener('click', enableAudio, { once: true });
    
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('click', enableAudio);
    };
  }, []);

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
    if (!audioEnabled) return;

    const textTH = `เชิญหมายเลข ${queue} ที่เซลล์แกลเลอรีครับ`;
    const textEN = `Queue ${queue}, please wait at the sale gallery`;
    
    const speakOnce = (text: string, lang: string, delay: number) => {
      setTimeout(() => {
        const speech = new SpeechSynthesisUtterance(text);
        speech.lang = lang;
        speech.rate = 0.9;
        speech.pitch = 1.0;

        const voices = speechSynthesis.getVoices();
        let voice;
        
        if (lang.startsWith('th')) {
          voice = voices.find(v => v.lang.includes("th") && v.name.includes("Male")) || voices.find(v => v.lang.includes("th"));
        } else {
          voice = voices.find(v => 
            v.lang.includes("en") && 
            (v.name.includes("Male") || v.name.includes("David") || v.name.includes("Google US English Male"))
          ) || voices.find(v => v.lang.includes("en"));
        }

        if (voice) speech.voice = voice;
        window.speechSynthesis.speak(speech);
      }, delay);
    };

    playDing();
    speakOnce(textTH, "th-TH", 500);
    speakOnce(textEN, "en-US", 4000);
    speakOnce(textTH, "th-TH", 7500);
  };

  const handleSendQueue = async (index: number, counter: number) => {
    const queueNumber = queues[index].trim();
    if (!queueNumber) {
      alert("Please enter a queue number.");
      return;
    }

    try {
      const res = await apiFetch<{ data: QueueItem }>('/api/queue', {
        method: 'POST',
        headers: { 'x-queue-key': queueKey },
        body: JSON.stringify({ queue: queueNumber, counter }),
      });
      if (res?.data) setHistory(prev => [res.data, ...prev].slice(0, 5));

      speakQueue(queueNumber, counter);

      // Clear the local input
      const newQueues = [...queues];
      newQueues[index] = '';
      setQueues(newQueues);
    } catch (error) {
      console.error("Error adding queue call:", error);
      alert("Failed to send queue. Please check connection.");
    }
  };

  const handleClearHistory = async () => {
    if (!confirm("Do you want to clear the display screen?")) return;

    try {
      await apiFetch('/api/queue', { method: 'DELETE', headers: { 'x-queue-key': queueKey } });
      setHistory([]);
      alert("Display cleared.");
    } catch (error) {
      console.error("Error clearing history:", error);
      alert("Failed to clear history.");
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/queue/auth', { method: 'POST', body: JSON.stringify({ password }) });
      setQueueKey(password);
      try { localStorage.setItem('queue_key', password); } catch { /* ignore */ }
      setIsAuthenticated(true);
      setError(false);
    } catch {
      setError(true);
      setPassword('');
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] p-6">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-white p-8 rounded-[2.5rem] border border-slate-200 shadow-2xl max-w-sm w-full text-center space-y-6"
        >
          <div className="w-20 h-20 bg-[#c9a84c]/10 rounded-full flex items-center justify-center mx-auto">
            <Key size={32} className="text-[#c9a84c]" />
          </div>
          <div>
            <h2 className="text-2xl font-black uppercase tracking-tight text-slate-900">Queue Access</h2>
            <p className="text-slate-500 font-medium text-sm">Please enter password to continue</p>
          </div>
          <form onSubmit={handleLogin} className="space-y-4">
            <input 
              type="password"
              placeholder="Enter password..."
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={cn(
                "w-full px-6 py-4 rounded-2xl bg-slate-50 border-2 font-bold text-center outline-none transition-all",
                error ? "border-rose-500 bg-rose-50 text-rose-900" : "border-transparent focus:border-[#c9a84c]/50 focus:bg-white"
              )}
              autoFocus
            />
            {error && <p className="text-rose-500 text-xs font-bold uppercase animate-bounce">Incorrect Password</p>}
            <button 
              type="submit"
              className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black uppercase tracking-widest hover:bg-[#c9a84c] hover:text-black transition-all active:scale-95"
            >
              Unlock
            </button>
          </form>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-display font-black text-slate-900 uppercase tracking-tight flex items-center gap-3">
            <Users size={32} className="text-[#c9a84c]" />
            Queue Input Manager
          </h2>
          <p className="text-slate-500 font-medium text-sm">Call queues to Sale Gallery</p>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={() => {
              const url = window.location.origin + window.location.pathname + '?view=display';
              window.open(url, '_blank');
            }}
            className="flex items-center gap-2 px-4 py-2 bg-[#c9a84c] text-black rounded-xl font-bold text-sm hover:scale-105 transition-all shadow-lg shadow-[#c9a84c]/20"
          >
            <ExternalLink size={16} />
            Open Monitor (TV)
          </button>
          <button 
            onClick={handleClearHistory}
            className="flex items-center gap-2 px-4 py-2 bg-rose-500 text-white rounded-xl font-bold text-sm hover:bg-rose-600 transition-colors shadow-lg shadow-rose-500/20"
          >
            <Trash2 size={16} />
            Clear Display
          </button>
        </div>
      </div>

      <div className="grid gap-4">
        {queues.map((val, idx) => (
          <motion.div 
            key={`queue-input-slot-${idx}`}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05 }}
            className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center gap-4 group hover:border-[#c9a84c] transition-colors"
          >
            <div className="relative flex-1 w-full">
              <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                <Hash size={20} />
              </div>
              <input 
                type="text"
                placeholder={`Queue number ${idx + 1}`}
                value={val}
                onChange={(e) => {
                  const newQueues = [...queues];
                  newQueues[idx] = e.target.value;
                  setQueues(newQueues);
                }}
                className="w-full pl-12 pr-4 py-4 rounded-xl border-none bg-slate-50 text-slate-900 font-bold text-xl placeholder:text-slate-300 focus:ring-2 focus:ring-[#c9a84c]/20 outline-none transition-all"
              />
            </div>
            
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] font-black uppercase text-slate-400 mr-2">Stations:</span>
              {[1, 2, 3, 4, 5].map(counter => (
                <button
                  key={`station-call-${idx}-${counter}`}
                  onClick={() => handleSendQueue(idx, counter)}
                  className="w-12 h-12 rounded-xl bg-slate-900 text-white font-black text-lg hover:bg-[#c9a84c] hover:text-black transition-all active:scale-95 shadow-lg shadow-black/5"
                >
                  {counter}
                </button>
              ))}
            </div>
          </motion.div>
        ))}
      </div>

      {history.length > 0 && (
        <div className="space-y-4 pt-4 border-t border-slate-200">
          <h3 className="text-xs font-black uppercase text-slate-400 tracking-widest flex items-center gap-2">
            <Volume2 size={14} />
            Recent Calls
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            <AnimatePresence mode="popLayout">
              {history.map((item, idx) => (
                <motion.div
                  key={item.id || `hist-time-${item.time}-${idx}`}
                  layout
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.8, opacity: 0 }}
                  className={cn(
                    "p-4 rounded-2xl border flex flex-col items-center justify-center text-center transition-all",
                    idx === 0 ? "bg-[#c9a84c]/10 border-[#c9a84c] scale-105 shadow-xl shadow-[#c9a84c]/10" : "bg-white border-slate-100 opacity-60 hover:opacity-100"
                  )}
                >
                  <div className="text-[10px] font-black uppercase text-slate-400 mb-1">Queue</div>
                  <div className="text-2xl font-black text-slate-900 leading-none mb-2">{item.queue}</div>
                  <div className="w-full h-px bg-slate-100 my-2" />
                  <div className="text-[10px] font-black uppercase text-[#c9a84c]">Sale Gallery</div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}
    </div>
  );
};
