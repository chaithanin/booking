import { describe, it, expect } from 'vitest';
import { classifyImage, getHardcodedImages, getRoomPreview, summarizeRoomImages } from './roomImages';
import type { Room } from '../types';

const room = (o: Partial<Room>): Room => ({
  Project: '', Building: '', Floor: '', Room: '', Status: 'Available', Size: '', View: '', Price: 0, Type: '', LastUpdate: '', Note: '', ...o,
} as Room);

describe('classifyImage', () => {
  it('treats plans / renders / placeholders as plan', () => {
    expect(classifyImage('/T/TA002.jpg')).toBe('plan');
    expect(classifyImage('/LA.jpg')).toBe('plan');
    expect(classifyImage('/MARINA/Studio.jpg')).toBe('plan');
    expect(classifyImage('https://storage.googleapis.com/x/room-layouts/Harmonia%20City%20Garden/Unit%20Plan/One%20Bedroom.jpg')).toBe('plan');
    expect(classifyImage('https://storage.googleapis.com/x/room-layouts/City%20Garden%20Tower/1304/ChatGPT%20Image%20Jun%2026.png')).toBe('plan');
    expect(classifyImage('https://storage.googleapis.com/x/room-layouts/City%20Garden%20Tower/1720/UNI_01_1BR_A%20-%20City%20Garden%20Tower.jpg')).toBe('plan');
    expect(classifyImage('https://storage.googleapis.com/x/room-layouts/City%20Garden%20Pattaya/CGP%20A604/2Bedroom70.png')).toBe('plan');
  });
  it('treats photos and uploads as photo', () => {
    expect(classifyImage('/ROOM2/The Cloud Pattaya/308/2.jpg')).toBe('photo');
    expect(classifyImage('https://storage.googleapis.com/x/room-layouts/City%20Garden%20Pattaya/A604/LINE_NOTE_260610_1.jpg')).toBe('photo');
    expect(classifyImage('https://storage.googleapis.com/bucket/room-details/abc.jpg')).toBe('photo');
    expect(classifyImage('data:image/jpeg;base64,AAAA')).toBe('photo');
    expect(classifyImage('')).toBe('none');
    expect(classifyImage('/soon.jpg')).toBe('none'); // placeholder ไม่นับเป็นรูป
  });
});

describe('summarizeRoomImages', () => {
  it('finds hardcoded photos for known rooms', () => {
    const r = room({ Project: 'The Cloud Pattaya', Building: 'A', Room: '308' });
    expect(getHardcodedImages(r).length).toBeGreaterThan(0);
    const s = summarizeRoomImages(r);
    expect(s.photos.length).toBeGreaterThan(0);
    expect(s.sources).toContain('hardcoded');
  });
  it('marks Marina rooms with only a type plan as no photo', () => {
    const r = room({ Project: 'Marina Golden Bay Victoria', Building: 'A', Room: '101', Type: 'Studio' });
    expect(getRoomPreview(r)).toMatch(/Studio\.jpg$/);
    const s = summarizeRoomImages(r);
    expect(s.photos).toEqual([]);
    expect(s.plans.length).toBe(1);
  });
  it('counts RoomDetail uploads and Room.imageUrl as photos', () => {
    const r = room({ Project: 'Marina Golden Bay Victoria', Building: 'A', Room: '102', Type: 'Studio', ImageUrl: 'https://cdn/x/102.jpg' });
    expect(summarizeRoomImages(r).sources).toEqual(['room.imageUrl']);
    const s = summarizeRoomImages(room({ Project: 'X', Building: 'B', Room: '5' }), ['https://storage.googleapis.com/b/room-details/k.jpg']);
    expect(s.photos.length).toBe(1);
    expect(s.sources).toEqual(['room-details']);
  });
  it('reports no image at all for a room that falls back to /soon.jpg', () => {
    const r = room({ Project: 'Olympus City Garden', Building: 'C', Room: 'C101' });
    expect(getRoomPreview(r)).toBe('/soon.jpg');
    const s = summarizeRoomImages(r);
    expect(s.photos).toEqual([]);
    expect(s.plans).toEqual([]);
  });
  it('Harmonia rooms use the local unit plan and count as plan, not photo', () => {
    const r = room({ Project: 'Harmonia City Garden Pattaya', Building: 'DIAMOND', Room: 'D209', Type: 'One Bedroom' });
    expect(getHardcodedImages(r)).toEqual([]);
    expect(getRoomPreview(r)).toBe('/HARMONIA/OneBedroom.jpg');
    const s = summarizeRoomImages(r);
    expect(s.photos).toEqual([]);
    expect(s.plans).toEqual(['/HARMONIA/OneBedroom.jpg']);
  });
});

describe('รูปที่ผู้ดูแลเลือกเองใน Edit Room', () => {
  const loveitA = { Project: 'LOVEIT', Building: 'A', Room: '1202', Type: '1 Bedroom', Status: 'Available' } as any;

  it('ชนะกติกาอัตโนมัติ — เลือกแล้วหน้าจอเปลี่ยนจริง', () => {
    expect(getRoomPreview(loveitA)).toBe('/T/TA001.jpg');                       // ค่าอัตโนมัติเดิม
    expect(getRoomPreview({ ...loveitA, ImageUrl: '/T/TA008.jpg' })).toBe('/T/TA008.jpg');
  });

  it('ค่าว่าง / ช่องว่างล้วน ถือว่าไม่ได้เลือก กลับไปใช้อัตโนมัติ', () => {
    expect(getRoomPreview({ ...loveitA, ImageUrl: '' })).toBe('/T/TA001.jpg');
    expect(getRoomPreview({ ...loveitA, ImageUrl: '   ' })).toBe('/T/TA001.jpg');
    expect(getRoomPreview({ ...loveitA, ImageUrl: undefined })).toBe('/T/TA001.jpg');
  });

  it('รูปที่ส่งเข้ามาตรง ๆ (รูปห้องจริงที่อัปโหลด) ยังมาก่อนรูปที่เลือก', () => {
    expect(getRoomPreview({ ...loveitA, ImageUrl: '/T/TA008.jpg' }, ['/uploaded/photo.jpg'])).toBe('/uploaded/photo.jpg');
  });

  it('ห้องที่ไม่มีกติกาอัตโนมัติก็เลือกรูปได้', () => {
    const unknown = { Project: 'ไม่มีในกติกา', Building: 'Z', Room: '9999', Type: 'Penthouse', Status: 'Available' } as any;
    expect(getRoomPreview(unknown)).toBe('/soon.jpg');
    expect(getRoomPreview({ ...unknown, ImageUrl: '/OLYMPUS/APOLLO.jpg' })).toBe('/OLYMPUS/APOLLO.jpg');
  });
});

describe('getRoomPreview: รูปของแบบห้องที่อัปไว้', () => {
  const a805 = (o: Partial<Room> = {}) =>
    room({ Project: 'Project LOVEIT', Building: 'A', Room: 'A805', Type: 'A · TYPE 001', ...o });

  it('ไม่มีรูปแบบห้อง ยังใช้ตารางที่ฝังไว้ในโค้ดเหมือนเดิม', () => {
    expect(getRoomPreview(a805())).toBe('/T/TA001.jpg');
  });

  it('มีรูปแบบห้อง ต้องชนะตารางที่ฝังไว้ — ไม่งั้นอัปรูปแล้วหน้าจองไม่เปลี่ยน', () => {
    const url = 'https://storage.googleapis.com/x/room-types/LOVEIT_A%20%C2%B7%20TYPE%20001.jpg';
    expect(getRoomPreview(a805({ TypeImageUrl: url }))).toBe(url);
  });

  it('รูปที่ตั้งไว้ที่ห้องเองยังชนะรูปของแบบห้อง', () => {
    const own = 'https://storage.googleapis.com/x/rooms/A805.jpg';
    expect(getRoomPreview(a805({ ImageUrl: own, TypeImageUrl: 'https://storage.googleapis.com/x/t.jpg' }))).toBe(own);
  });

  it('รูปถ่ายจริงของห้องนั้นชนะรูปแบบแปลนของแบบห้อง', () => {
    const r = room({ Project: 'City Garden Tropicana', Building: 'A', Room: 'A608', TypeImageUrl: 'https://storage.googleapis.com/x/t.jpg' });
    expect(getRoomPreview(r)).toBe('/ROOM2/City Garden Tropicana/608/1.jpg');
  });

  it('ค่าว่างหรือช่องว่างล้วนไม่ถือว่ามีรูป', () => {
    for (const v of ['', '   ', undefined]) expect(getRoomPreview(a805({ TypeImageUrl: v })), String(v)).toBe('/T/TA001.jpg');
  });
});
