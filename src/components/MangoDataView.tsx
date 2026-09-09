import React, { useState } from 'react';
import { fetchAipRoomStatus } from '../services/api';
import { RefreshCcw, Send } from 'lucide-react';

export const MangoDataView: React.FC = () => {
  const [path, setPath] = useState('');
  const [method, setMethod] = useState<'GET' | 'POST'>('GET');
  const [payloadText, setPayloadText] = useState('{\n  \n}');
  
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    setData(null);
    try {
      let parsedPayload = {};
      if (method !== 'GET' && payloadText.trim()) {
        try {
          parsedPayload = JSON.parse(payloadText);
        } catch (e) {
          throw new Error('Invalid JSON payload');
        }
      }
      
      const res = await fetchAipRoomStatus(path, parsedPayload, method);
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Error loading AIP data');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 overflow-auto max-h-[100vh] h-full bg-white flex flex-col">
      <div className="flex items-center justify-between mb-6 shrink-0">
        <h2 className="text-2xl font-bold font-display text-slate-800">Mango Data (AIP API)</h2>
      </div>

      <div className="flex flex-col gap-4 mb-6 shrink-0">
        <div className="flex gap-4">
          <select 
            value={method} 
            onChange={(e) => setMethod(e.target.value as any)}
            className="border border-slate-300 rounded-lg px-3 py-2 bg-slate-50 font-medium"
          >
            <option value="GET">GET</option>
            <option value="POST">POST</option>
          </select>
          <div className="flex-1 flex border border-slate-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-slate-900">
            <div className="bg-slate-100 text-slate-500 px-3 py-2 border-r border-slate-300 font-mono text-sm flex items-center">
              /api/adapter/
            </div>
            <input 
              type="text" 
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder="YOUR_PATH"
              className="flex-1 px-3 py-2 outline-none font-mono text-sm"
            />
          </div>
          <button
            onClick={loadData}
            disabled={loading}
            className="flex items-center gap-2 px-6 py-2 bg-slate-900 text-white font-bold rounded-lg hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? <RefreshCcw size={16} className="animate-spin" /> : <Send size={16} />}
            Send Request
          </button>
        </div>

        {method !== 'GET' && (
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">Payload (JSON)</label>
            <textarea 
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              className="w-full border border-slate-300 rounded-lg p-3 font-mono text-sm h-32 focus:ring-2 focus:ring-slate-900 outline-none"
              placeholder="{}"
            />
          </div>
        )}
      </div>

      <div className="flex-1 flex flex-col min-h-0">
        <h3 className="font-bold text-slate-700 mb-2">Response</h3>
        <div className="flex-1 bg-slate-900 rounded-xl overflow-auto p-4 flex flex-col">
          {loading ? (
             <div className="text-slate-400">Loading AIP Data...</div>
          ) : error ? (
            <div className="text-red-400 font-mono text-sm">{error}</div>
          ) : data ? (
            <pre className="text-green-400 font-mono text-sm whitespace-pre-wrap">
              {typeof data === 'object' ? JSON.stringify(data, null, 2) : String(data)}
            </pre>
          ) : (
            <div className="text-slate-500 italic">No request sent yet.</div>
          )}
        </div>
      </div>
    </div>
  );
};
