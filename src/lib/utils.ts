import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number) {
  return new Intl.NumberFormat('th-TH', {
    style: 'decimal',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatRoomType(type: string | undefined): string {
  const t = String(type || '1BED').trim();
  const lower = t.toLowerCase();
  if (lower === '1bed' || lower === '1 bed') return '1Bedroom';
  if (lower === '2beds' || lower === '2 beds' || lower === '2bed') return '2Bedroom';
  return t;
}

export function formatCompactCurrency(value: number) {
  return (value / 1000000).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + ' M';
}

export function formatDisplayPrice(value: number | string | undefined | null) {
  const numValue = Number(value);
  if (!numValue || isNaN(numValue) || numValue === 0) {
    return "-";
  }
  return formatCurrency(numValue);
}

export function getRoomPrice(room: any) {
  if (!room) return 0;
  
  const projName = String(room.Project || '').toUpperCase().trim();
  const isCGProject = [
      'CITY GARDEN PATTAYA',
      'CITY GARDEN PRATUMNAK',
      'CITY GARDEN TOWER',
      'CITY GARDEN TROPICANA',
      'OLYMPUS CITY GARDEN',
      'OLYMPUS CITY GARDEN -',
      'PARADISE OCEAN VIEW',
      'THE CLOUD PATTAYA'
  ].includes(projName);

  let price: any = 0;
  
  if (isCGProject) {
    if (room.Quota === 'FQ') price = room.PriceFQ || 0;
    else if (room.Quota === 'TQ') price = room.PriceTQ || 0;
    else if (room.Quota === 'TC') price = room.PriceTC || 0;
    else price = room.Price || 0;
  } else {
    if (room.Quota === 'FQ') price = room.PriceFQ || room.Price || 0;
    else if (room.Quota === 'TQ') price = room.PriceTQ || room.Price || 0;
    else if (room.Quota === 'TC') price = room.PriceTC || room.Price || 0;
    else price = room.PriceTC || room.Price || 0;
  }
  
  if (typeof price === 'string') {
    const parsed = Number(price.replace(/[^0-9.-]+/g, ""));
    return isNaN(parsed) ? 0 : parsed;
  }
  return price || 0;
}

export const APP_CACHE_BUSTER = new Date().getTime();

export function getFloorPlanUrl(room: any) {
  if (!room) return undefined;
  
  const projName = String(room.Project || '').toUpperCase().trim();
  const b = String(room.Building).toUpperCase();
  const floorNum = parseInt(String(room.Floor));

  if (projName.includes('LUMINA')) {
    return `/LUMINA/Lumina.jpg?v=${APP_CACHE_BUSTER}`;
  }

  if (projName.includes('LOVEIT') || projName.includes('LOVE IT') || ['A', 'B', 'C', 'D'].includes(b)) {
    if (b === "B") {
      if (floorNum === 1) return `/BP1.jpg?v=${APP_CACHE_BUSTER}`;
      if (floorNum === 2) return `/BP2.jpg?v=${APP_CACHE_BUSTER}`;
      if (floorNum >= 3 && floorNum <= 8) return `/BP38.jpg?v=${APP_CACHE_BUSTER}`;
    }
    if (b === "C") {
      return `/CP1.jpg?v=${APP_CACHE_BUSTER}`;
    }
    if (b === "D") {
      return `/DP1.jpg?v=${APP_CACHE_BUSTER}`;
    }
    if (b === "A") {
      if (floorNum === 1) return `/PA1.jpg?v=${APP_CACHE_BUSTER}`;
      if (floorNum === 2) return `/PA2.jpg?v=${APP_CACHE_BUSTER}`;
      if (floorNum >= 3 && floorNum <= 8) return `/PA38.jpg?v=${APP_CACHE_BUSTER}`;
    }
  }
  
  return undefined;
}

export function getBookingFee(room: any) {
  if (!room) return 0;
  const projName = String(room.Project || '').toUpperCase().trim();
  const b = String(room.Building || '').toUpperCase().trim();
  const isLumina = projName.includes('LUMINA') || b.includes('LUMINA') || b === 'HOUSE';
  if (isLumina) return 200000;
  return 100000;
}

export function getStatusColor(status: string, room?: any) {
  const type = String(room?.Type || '').toLowerCase().trim();
  if (type === 'robby' || type === 'lobby') {
    return 'bg-slate-400';
  }
  switch (status) {
    case 'Available':
      return 'bg-emerald-500';
    case 'Pending':
      return 'bg-amber-500';
    case 'Waiting Payment':
      return 'bg-yellow-500';
    case 'Booked':
      return 'bg-rose-500';
    default:
      return 'bg-slate-400';
  }
}
