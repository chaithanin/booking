import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { X, Upload, Plus, Trash2, Image as ImageIcon } from 'lucide-react';
import { Room } from '../types';
import { cn } from '../lib/utils';
import { apiFetch } from '../lib/apiClient';

interface OtherProjectEditModalProps {
  room: Room;
  onClose: () => void;
  onUpdateSuccess: (images: string[], description: string) => void;
}

export const OtherProjectEditModal: React.FC<OtherProjectEditModalProps> = ({ room, onClose, onUpdateSuccess }) => {
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const getDocId = () => encodeURIComponent(`${room.Project}_${room.Building}_${room.Room}`);

  useEffect(() => {
    const fetchDetails = async () => {
      try {
        const res = await apiFetch<{ data: { description?: string; images?: string[] } | null }>(`/api/room-details/${getDocId()}`);
        if (res?.data) {
          setDescription(res.data.description || '');
          setImages(res.data.images || []);
        }
      } catch (e) {
        console.warn("Failed to load details", e);
      } finally {
        setIsLoading(false);
      }
    };
    fetchDetails();
  }, [room]);

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    setIsUploading(true);
    try {
      const newBase64Images: string[] = await Promise.all(
        Array.from(files)
          .filter(file => file.type.startsWith('image/'))
          .map(file => new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target?.result as string);
            reader.readAsDataURL(file);
          }))
      );

      if (newBase64Images.length === 0) {
        setIsUploading(false);
        return;
      }

      setImages(prev => [...prev, ...newBase64Images]);
    } catch(e) {
      console.error(e);
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => addFiles(e.target.files);
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    addFiles(e.dataTransfer.files);
  };
  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(false); };

  const removeImage = (index: number) => {
    setImages(prev => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    setIsUploading(true);
    try {
      // รูปที่อัปโหลด (data URL) และลิงก์รูป ถูกเก็บในฐานข้อมูลของระบบโดยตรง
      const finalImages = [...images];
      await apiFetch(`/api/room-details/${getDocId()}`, {
        method: 'PUT',
        body: JSON.stringify({ description, images: finalImages }),
      });

      onUpdateSuccess(finalImages, description);
      onClose();
    } catch(err) {
      console.error("Save failed", err);
      alert("Failed to save changes.");
    } finally {
      setIsUploading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="fixed inset-0 z-[10005] flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
         <div className="relative z-10 bg-white rounded-xl p-8 flex flex-col items-center">
            <span className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#c9a84c]"></span>
         </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[10005] flex items-center justify-center p-4 md:p-8">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-md" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="relative z-10 w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50">
          <div>
            <h3 className="font-black text-slate-800 text-lg leading-none mb-1">Edit Room Details</h3>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{room.Project} - Building {room.Building || '-'} - Room {room.Room}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-200 rounded-full transition-colors">
            <X size={20} className="text-slate-500" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-6">
          <div>
            <label className="text-xs font-black uppercase text-slate-500 mb-2 block tracking-widest">Description / Details</label>
            <textarea 
              value={description}
              onChange={e => setDescription(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm font-medium outline-none focus:border-[#c9a84c]/50 transition-colors"
              rows={4}
              placeholder="Add room details, furniture info, orientation, etc."
            />
          </div>

          <div>
             <div className="flex justify-between items-end mb-2">
                <label className="text-xs font-black uppercase text-slate-500 block tracking-widest">Room Photos & Links</label>
             </div>

             <div className="flex gap-2 mb-3">
               <input 
                 type="text" 
                 placeholder="Paste image link or Google Drive URL and press Add" 
                 className="flex-1 bg-white border border-slate-200 rounded-xl p-2.5 text-sm font-medium outline-none focus:border-[#c9a84c]/50 transition-colors"
                 onKeyDown={(e) => {
                   if (e.key === 'Enter') {
                     e.preventDefault();
                     const input = e.currentTarget;
                     const val = input.value.trim();
                     if (val) {
                       let finalUrl = val;
                       try {
                         const parsed = new URL(val);
                         if (parsed.hostname.includes('drive.google.com')) {
                           const idParam = parsed.searchParams.get('id');
                           if (idParam) {
                             finalUrl = `https://drive.google.com/uc?id=${idParam}`;
                           } else {
                             const match = val.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
                             if (match && match[1]) {
                               finalUrl = `https://drive.google.com/uc?id=${match[1]}`;
                             }
                           }
                         }
                       } catch(err) { /* ignore */ }
                       setImages(prev => [...prev, finalUrl]);
                       input.value = '';
                     }
                   }
                 }}
               />
               <button 
                 type="button"
                 onClick={(e) => {
                   const input = e.currentTarget.previousElementSibling as HTMLInputElement;
                   const val = input.value.trim();
                   if (val) {
                     let finalUrl = val;
                     try {
                       const parsed = new URL(val);
                       if (parsed.hostname.includes('drive.google.com')) {
                         const idParam = parsed.searchParams.get('id');
                         if (idParam) {
                           finalUrl = `https://drive.google.com/uc?id=${idParam}`;
                         } else {
                           const match = val.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
                           if (match && match[1]) {
                             finalUrl = `https://drive.google.com/uc?id=${match[1]}`;
                           }
                         }
                       }
                     } catch(err) { /* ignore */ }
                     setImages(prev => [...prev, finalUrl]);
                     input.value = '';
                   }
                 }}
                 className="px-4 py-2.5 bg-slate-200 text-slate-700 font-bold rounded-xl hover:bg-slate-300 transition-colors whitespace-nowrap text-xs uppercase cursor-pointer"
               >
                 Add Link
               </button>
             </div>
             
             <div 
               onDrop={handleDrop}
               onDragOver={handleDragOver}
               onDragLeave={handleDragLeave}
               className={cn(
                 "p-4 border-2 border-dashed rounded-xl transition-colors min-h-[160px] flex flex-col justify-center",
                 isDragging ? "border-[#c9a84c] bg-amber-50/50" : "border-slate-200 bg-slate-50"
               )}
             >
                {images.length > 0 ? (
                  <div className="flex flex-wrap gap-3">
                    {images.map((img, i) => (
                      <div key={i} className="w-24 h-24 rounded-xl overflow-hidden border border-slate-200 relative group shrink-0">
                        <img src={img} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        <button 
                          onClick={() => removeImage(i)} 
                          className="absolute inset-0 bg-red-600/50 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center transition backdrop-blur-sm"
                        >
                          <Trash2 size={16}/>
                        </button>
                      </div>
                    ))}
                    <label className="w-24 h-24 rounded-xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 hover:bg-slate-100 cursor-pointer transition shrink-0">
                      <Plus size={20} />
                      <span className="text-[10px] mt-1 font-bold">Add</span>
                      <input type="file" multiple accept="image/*" className="hidden" onChange={handleFileUpload} />
                    </label>
                  </div>
                ) : (
                  <div className="text-center">
                    <ImageIcon size={32} className="mx-auto text-slate-300 mb-2" />
                    <p className="text-sm font-bold text-slate-500">Drag and drop images here</p>
                    <p className="text-xs text-slate-400 mt-1">or click to browse files</p>
                    <label className="mt-4 inline-block bg-slate-200 text-slate-700 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer hover:bg-slate-300 transition-colors">
                      Browse Files
                      <input type="file" multiple accept="image/*" className="hidden" onChange={handleFileUpload} />
                    </label>
                  </div>
                )}
             </div>
          </div>
        </div>

        <div className="p-5 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={isUploading} className="px-5 py-2.5 font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition-colors disabled:opacity-50">
            Cancel
          </button>
          <button 
            type="button" 
            onClick={handleSave} 
            disabled={isUploading} 
            className="px-5 py-2.5 bg-slate-900 text-white font-bold rounded-xl hover:bg-slate-800 transition-colors disabled:opacity-50 flex items-center gap-2 shadow-lg shadow-slate-900/20"
          >
            {isUploading && <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></span>}
            {isUploading ? 'Saving...' : 'Save Details'}
          </button>
        </div>
      </motion.div>
    </div>
  );
};
