# Project Management (โครงการ → อาคาร → ชั้น → ห้อง)

เมนู **Menu → Project Management** (Admin หรือสิทธิ์ `project.view` / `project.manage`)

```
PROJECT
├── Project Information (โลโก้ + thumbnail อัตโนมัติ, รหัส, ประเภท, ผู้พัฒนา, ที่ตั้ง, สถานะ, Settings)
├── Buildings
│   ├── Building A  (ชื่อ/รหัส/ประเภท/จำนวนชั้น/ห้องต่อชั้น/รูปตึก/แปลนตึก/สถานะ)
│   │   ├── Floors  (เลขชั้น, label, prefix เลขห้อง, จำนวนห้อง)
│   │   │   ├── Floor Plan (เวอร์ชัน + พิกัดห้อง rect/polygon เป็น %)
│   │   │   └── Units  (0101, 0102, … สร้างอัตโนมัติ หรือกำหนดเอง)
│   │   └── Building Plan
│   └── Building B
├── Site Plan (แปลนโครงการ + พื้นที่ตึก → คลิกเข้าแปลนชั้น)
├── Room Types (template: ขนาด ห้องนอน ห้องน้ำ ราคามาตรฐาน รูป)
├── Units (Import Excel พร้อม preview valid / existing / duplicate / invalid)
└── Project Dashboard (ยอดรวม, ยอดขายรายเดือน, สถานะ, ตึก, ชั้น, ช่วงราคา, แบบห้อง)
```

## หลักการออกแบบ — ไม่ทำให้ Matrix / Booking เดิมพัง

- **ห้องยังอยู่ในตาราง `Room` เดิม** ผูกกับโครงการด้วยชื่อ (`Room.project = Project.name`), ตึกด้วย `Room.building = Building.name`, ชั้นด้วย `Room.floor = Floor.label`
  → หน้า Matrix, การจอง, ใบเสนอราคา, webhook ทำงานเหมือนเดิมทุกอย่าง
- เปลี่ยนชื่อโครงการ/ตึก/ชั้นในหน้าจัดการ → ระบบย้ายห้อง (และประวัติ BookingLog/RoomAudit) ไปชื่อใหม่ให้ในทรานแซกชันเดียว
- โครงการที่มีอยู่แล้วในข้อมูลห้อง (LOVEIT, Marina, …) ถูกสร้างเป็นการ์ดให้อัตโนมัติเมื่อเปิดหน้า (sync จาก `Room`) — ไม่แตะข้อมูลห้อง
- โครงการใหม่ปรากฏเป็นแท็บในหน้าขายอัตโนมัติ (จัดกลุ่มแบบ "other" ตามชื่อโครงการ พร้อมโลโก้)

## ตารางใหม่ (migration `20260910074240_project_management`)

| ตาราง | เก็บอะไร |
| --- | --- |
| `Project` | name (unique), code (unique), type Condo/Villa/Hotel/Apartment, developer, location, address, description, logoUrl, logoThumbUrl, status active/inactive, settings (JSON), sitePlanUrl, sitePlanShapes |
| `Building` | projectId, name, code, type, floorsCount, unitsPerFloor, imageUrl, planUrl, status |
| `Floor` | buildingId, number, label, prefix, unitsCount |
| `FloorPlan` | projectId, buildingId, floorId, **version**, fileUrl, sourceUrl (PDF ต้นฉบับ), mime, width, height, **shapes** = `[{ id, room, type: "rect"|"polygon", points: [{x,y}] % }]` |
| `RoomType` | projectId, name, sqm, bedrooms, bathrooms, standardPrice, imageUrl |
| `Room` (+คอลัมน์) | `direction`, `imageUrl` |

แปลนชั้นไม่ได้เก็บแค่ URL รูป: เก็บ `floor_plan_id`, `version`, building, floor และพิกัด/รูปหลายเหลี่ยมของแต่ละห้อง
→ หน้าขายคลิกห้องจากแปลนแล้วเปิดข้อมูลห้องได้จริง และสีห้องบนแปลนเปลี่ยนตามสถานะปัจจุบัน

## ไฟล์แนบ

โลโก้ (PNG/JPG/SVG/WebP) — ระบบสร้าง thumbnail 256px ให้เอง; แปลน (PNG/JPG/SVG/WebP/**PDF** — หน้าแรกถูกแปลงเป็น PNG ในเบราว์เซอร์ด้วย pdf.js และเก็บ PDF ต้นฉบับไว้ด้วย)
ตั้ง `GCS_BUCKET` แล้วไฟล์ขึ้น Cloud Storage (`project-logos/`, `floor-plans/`, `site-plans/`, `building-images/`, `building-plans/`, `room-types/`); ไม่ตั้ง = เก็บเป็น data URI ใน DB (dev)

## สถานะกลาง (ทุกระบบใช้ร่วมกัน)

| Booking (`Room.status`) | สถานะกลาง | หมายเหตุ |
| --- | --- | --- |
| Available | `AVAILABLE` | |
| Pending (ล็อก 10 นาที) | `HOLDING` | |
| Reserved | `RESERVED` | |
| Waiting Payment | `BOOKED` | จองแล้ว รอชำระ |
| Booked | `SOLD` | ขายแล้ว |
| หมายเหตุมี `BLOCKED` / `NO ACTIVE` / `MAINTENANCE` | `BLOCKED` / `NO_ACTIVE` / `MAINTENANCE` | ทับสถานะด้านบน |

ตัวช่วย: `server/lib/projects.ts` → `unifiedStatus()`, `bookingStatusFromUnified()` (import รับรหัสกลางได้), ฝั่ง client `unifiedStatusOf()` ใน `src/services/projects.ts`
ใช้ชุดเดียวกันใน CTN Booking → Agency Care → Deal D → CollectPro

## API

| Method | Path | สิทธิ์ | หน้าที่ |
| --- | --- | --- | --- |
| GET | `/api/projects` | สาธารณะ (ล็อกอินเห็น inactive ด้วย `?all=1`) | รายชื่อโครงการ + โลโก้ (แท็บหน้าขาย) |
| GET | `/api/floor-plans?project=` | สาธารณะ | แปลนล่าสุดทุกชั้น + พิกัดห้อง + site plan (หน้าขาย) |
| GET | `/api/admin/projects` | project.view | การ์ดโครงการพร้อมสถิติ (sync จากห้องอัตโนมัติ, `?sync=0` ปิด) |
| POST / PATCH / DELETE | `/api/admin/projects[/:id]` | project.manage | สร้าง/แก้/ลบ (DELETE ต้อง `confirm` = ชื่อโครงการ, `deleteRooms` ลบห้องด้วย) |
| GET | `/api/admin/projects/:id` | project.view | โครงสร้างเต็ม (ตึก/ชั้น/แปลน/แบบห้อง + จำนวนห้องรายชั้น) |
| GET | `/api/admin/projects/:id/dashboard` | project.view | ตัวเลข + กราฟ |
| POST | `/api/admin/projects/:id/clone` | project.manage | โคลนโครงสร้าง (`copyUnits`, `copyFloorPlans`, `copyRoomTypes`) — ไม่คัดลอกการจอง/ลูกค้า/การชำระ/สถานะขาย |
| POST | `/api/admin/projects/:id/buildings`, PATCH/DELETE `/api/admin/buildings/:id` | project.manage | อาคาร (`createFloors` สร้างชั้น 1..N) |
| POST | `/api/admin/buildings/:id/floors` | project.manage | เพิ่มชั้น `{number,label,prefix,unitsCount}` หรือช่วง `{from,to,unitsCount}` |
| PATCH / DELETE | `/api/admin/floors/:id` | project.manage | แก้/ลบชั้น (เปลี่ยน label = ย้ายห้อง) |
| POST | `/api/admin/floors/:id/units` | project.manage | สร้างห้อง `{prefix, units, start, pad, separator}` หรือ `{codes:[…]}` + `roomTypeId`, `quota`, `dryRun` |
| POST | `/api/admin/floors/:id/plan` | project.manage | อัปโหลดแปลนชั้นเวอร์ชันใหม่ (สืบทอดพิกัดเดิม) |
| GET / PATCH / DELETE | `/api/admin/floor-plans/:id` | view / manage | อ่าน (พร้อมห้องของชั้น) / บันทึกพิกัด `{shapes}` / ลบเวอร์ชัน |
| POST / PATCH / DELETE | `/api/admin/projects/:id/room-types`, `/api/admin/room-types/:id` | project.manage | แบบห้อง (`applyToRooms` ปรับห้องว่างของแบบนั้นตาม template) |
| POST | `/api/admin/projects/import-preview` | project.manage | ตรวจไฟล์ก่อน import → valid / existing / duplicate / invalid |
| POST | `/api/admin/projects/sync-from-rooms` | project.manage | สร้างโครงการ/ตึก/ชั้นจากข้อมูลห้องที่มี |

Import ห้องจริงยังใช้ `POST /api/admin/rooms/import` เดิม (รองรับคอลัมน์ใหม่ `Unit ID`, `Room Type`, `SQM`, `Direction`, `Image`)

## Clickable Floor Plan

1. Manage → Buildings & Floors → ชั้นที่ต้องการ → **Upload plan**
2. Floor Plan Editor: เครื่องมือ Rectangle (ลาก) / Polygon (คลิกทีละจุด ดับเบิลคลิกปิด) / Select (ย้าย) — ระบบใส่เลขห้องที่ยังไม่ได้ผูกให้ตามลำดับ, ปุ่ม Auto-assign, Delete ลบพื้นที่, Ctrl+Z ย้อน
3. Save → หน้าขาย (การ์ดโครงการ → **Floor Plan** หรือแท็บโครงการ) แสดงแปลนพร้อมสีสถานะ คลิกห้อง → การ์ด Status / Type / Size / Price → View Detail / Booking
4. อัปโหลดเวอร์ชันใหม่ได้ตลอด พิกัดเดิมถูกคัดลอกไปเวอร์ชันใหม่

## Priority ที่ทำแล้ว

P0 Add/Edit/Delete Project, Logo, Building, Floor, Unit Management (สร้างอัตโนมัติ/กำหนดเอง/Room Management เดิม), Room Status กลาง, Import Excel + preview
P1 Floor Plan Upload (+PDF), Clickable Floor Plan, Building Plan, Site Plan, Room Template
P2 Clone Project, Project Dashboard + กราฟ
