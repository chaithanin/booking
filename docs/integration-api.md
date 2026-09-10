# Integration API v1 (Booking → ระบบภายนอก)

ให้ระบบภายนอก เช่น **Agency Care**, Deal D, CollectPro **ดึงข้อมูลจาก Booking** ด้วย API key
ทำงานฝั่ง Booking ทั้งหมด — **ไม่ต้องแก้/deploy อะไรในระบบปลายทาง** ปลายทางแค่เรียก HTTP GET มาที่ Booking

```
Base URL : https://booking.chaithanin.com/api/integration/v1
Header   : Authorization: Bearer bk_live_xxxxxxxx…   (หรือ X-API-Key: bk_live_…)
Format   : JSON, อ่านอย่างเดียว, แบ่งหน้า page/limit (limit สูงสุด 500)
Limit    : 600 คำขอ / นาที / คีย์ (เกินตอบ 429 + Retry-After)
```

## 1. สร้าง API key (ฝั่ง Booking)

Menu → **Integrations** (admin) → **New API key** → ตั้งชื่อ (เช่น "Agency Care") → เลือก scope → Create
คีย์แสดง **ครั้งเดียว** (`bk_live_…`) ระบบเก็บเฉพาะ SHA-256 กด Disable/Revoke ได้ทันทีถ้ารั่ว

| Scope | ใช้กับ | หมายเหตุ |
| --- | --- | --- |
| `read:projects` | `/me`, `/projects` | |
| `read:units` | `/units`, `/units/{project}/{unit}` | ไม่มีชื่อ/เบอร์ลูกค้า |
| `read:units:pii` | เพิ่ม `customer`, `mobile`, `payment` ใน `/units` | ให้เฉพาะระบบที่จำเป็นจริง ๆ (ค่าเริ่มต้นไม่เปิด) |
| `read:events` | `/events` | ใช้ซิงก์ยอดขายเอเจนซี่ |
| `read:agencies` | `/agencies/sales` | |
| `read:quotations` | `/quotations` | |

## 2. Endpoints

### GET /health (ไม่ต้องใช้คีย์)
`{ ok, version: "v1", source, time }`

### GET /me
ตรวจคีย์ → `{ ok, key: { id, name, scopes } }`

### GET /projects
```json
{ "ok": true, "data": [ { "name": "MARINA GOLDEN BAY VICTORIA", "code": "MARGOLBAYVIC", "type": "Condo", "status": "active",
  "buildings": [ { "name": "MGB", "code": "MGB", "floorsCount": 45 } ],
  "units": { "total": 702, "available": 172, "holding": 0, "reserved": 62, "booked": 0, "sold": 468, "blocked": 0, "inactive": 7, "maintenance": 0 } } ] }
```

### GET /units
พารามิเตอร์: `project`, `building`, `floor`, `unit`, `status` (ชื่อในระบบ: Available/Reserved/Pending/Waiting Payment/Booked), `statusCode` (สถานะกลาง), `quota` (TC/TQ/FQ), `agency` (ค้นหาบางส่วน), `updatedSince` (ISO เช่น `2026-09-01T00:00:00Z` — ดึงเฉพาะห้องที่เปลี่ยนหลังเวลานี้), `page`, `limit`
```json
{ "ok": true, "page": 1, "limit": 100, "total": 702, "pages": 8,
  "data": [ { "project": "MARINA GOLDEN BAY VICTORIA", "building": "MGB", "floor": "6", "unit": "601",
    "status": "Booked", "statusCode": "SOLD", "type": "1 Bedroom", "size": 28.7, "view": "Pattaya View", "direction": "",
    "price": { "tc": 2990000, "fq": 2990000, "tq": 2990000 }, "quota": "TC", "agency": "AG-001", "sale": "MS MARINA GAVVA",
    "bookingRef": "", "bookingTime": "2024-12-14T00:00:00.000Z", "note": "…", "updatedAt": "2026-09-10T09:40:00.000Z", "version": 3 } ] }
```
**สถานะกลาง** (`statusCode`): `AVAILABLE`, `HOLDING` (Pending), `RESERVED`, `BOOKED` (Waiting Payment), `SOLD` (Booked), `BLOCKED`, `NO_ACTIVE`, `MAINTENANCE` — ชุดเดียวกับที่ Project Management ใช้

### GET /units/{project}/{unit}
ห้องเดียว (404 ถ้าไม่พบ)

### GET /events  ← สำหรับซิงก์ยอดขายเอเจนซี่
เหตุการณ์เปลี่ยนสถานะทุกครั้ง (จอง ยกเลิก หมดเวลา แก้ในหน้าจัดการ) เรียงเก่า → ใหม่
พารามิเตอร์: `since` (ISO) **หรือ** `cursor` (ค่า `nextCursor` จากรอบก่อน — แนะนำ), `project`, `limit` (สูงสุด 500)
```json
{ "ok": true, "count": 2, "hasMore": false, "nextCursor": "log:cmtuzggky00097dq2ttza7amg",
  "data": [ { "id": "log:cmtuzggky00097dq2ttza7amg", "type": "booking.status_changed", "occurredAt": "2026-09-10T03:45:40.120Z",
    "project": "MARINA GOLDEN BAY VICTORIA", "room": { "code": "927", "building": "MGB", "floor": "9", "type": "1 Bedroom", "size": "35", "sizeValue": 35 },
    "fromStatus": "Available", "toStatus": "Booked", "fromStatusCode": "AVAILABLE", "toStatusCode": "SOLD", "sale_effect": 1,
    "quota": "FQ", "price": 3500000, "bookingRef": "BK-0001", "agency": "AG-001", "sale": "Anna", "byUser": { "id": "anna", "name": "Anna", "isAgency": false } } ] }
```
- `id` ไม่ซ้ำและคงที่ (ผูกกับ BookingLog) → ปลายทางเก็บ id ที่ประมวลผลแล้ว กันนับซ้ำ
- `sale_effect`: `+1` = ขายได้ (เข้า SOLD), `-1` = ยกเลิกการขาย (ออกจาก SOLD), `0` = ไม่กระทบยอด (จอง/รอชำระ)
- `agency` = ค่าที่เซลส์กรอกในช่อง Agency ตอนจอง (รหัสหรือชื่อเอเจนซี่) — ปลายทางจับคู่กับทะเบียนของตัวเอง
- **รูปแบบเดียวกับ webhook เดิม** (`docs/deploy-gcp.md`) จึงใช้ตัวประมวลผลเดิมของ Agency Care ได้ถ้าจะเปิดใช้

วิธีดึงต่อเนื่อง (ทุก 5–15 นาที):
```
1. ครั้งแรก:  GET /events?since=2026-01-01T00:00:00Z&limit=500
2. ประมวลผล data[], เก็บ nextCursor
3. รอบถัดไป: GET /events?cursor=<nextCursor>&limit=500   (ทำซ้ำจน hasMore = false)
```

### GET /agencies/sales
ยอดขายสรุปต่อเอเจนซี่จากสถานะห้องปัจจุบัน (ไม่ต้องประมวลผล event เอง)
พารามิเตอร์: `since` (นับเฉพาะการจองตั้งแต่วันที่), `project`, `agency`
```json
{ "ok": true, "generatedAt": "…", "count": 12, "data": [ { "agency": "AG-001", "sold": 14, "booked": 1, "reserved": 2, "holding": 0,
  "salesValue": 48200000, "lastSaleAt": "2026-09-01T04:12:00.000Z", "projects": { "MARINA GOLDEN BAY VICTORIA": 9, "Project LOVEIT": 5 },
  "units": [ { "project": "…", "unit": "927", "statusCode": "SOLD", "price": 3500000, "sale": "Anna", "bookingTime": "…" } ] } ] }
```

### GET /quotations
`since` (createdAt), `agency` (ชื่อหรือรหัส), `project`, `page`, `limit` → `quotationNo, project, unit, date, expireDate, status, quota, agency, agencyId, salesPerson, createdBy, createdAt`

## 3. ข้อผิดพลาด

| HTTP | ความหมาย |
| --- | --- |
| 401 | ไม่มีคีย์ / คีย์ไม่ถูกต้อง / ถูกเพิกถอน |
| 403 | คีย์ไม่มี scope ที่ endpoint ต้องการ (`{ error, scopes }`) |
| 400 | พารามิเตอร์ผิด (เช่น วันที่ไม่ใช่ ISO, cursor ไม่รู้จัก) |
| 429 | เกิน 600 คำขอ/นาที (`Retry-After` วินาที) |

## 4. สิ่งที่ต้องทำฝั่ง Agency Care (ผู้ดูแลทำเอง — Booking ไม่แตะระบบปลายทาง)

1. เก็บ API key ไว้ใน config/secret ของ Agency Care (เช่น `BOOKING_API_KEY`) และ base URL `https://booking.chaithanin.com/api/integration/v1`
2. ตั้ง job ดึง `GET /events` ตามขั้นตอนข้อ 2 แล้วอัปเดตยอดขายของเอเจนซี่ (`sale_effect` ±1 ต่อ `agency`) — หรือใช้ `GET /agencies/sales` แทนถ้าต้องการยอดรวมปัจจุบันโดยไม่ต้องเก็บ event
3. (ถ้าต้องการ) ดึง `GET /units?updatedSince=` เพื่อแสดงสถานะห้องล่าสุดในหน้า Agency Care
4. ไม่ต้องเปิด endpoint ใด ๆ ฝั่ง Agency Care และไม่ต้องแชร์ secret กลับมา — การเชื่อมต่อเป็นทางเดียว (Agency Care → Booking) ด้วยคีย์ที่เพิกถอนได้จากหน้า Integrations

## 5. ทดสอบเร็ว ๆ

```bash
KEY=bk_live_…
curl -s -H "Authorization: Bearer $KEY" https://booking.chaithanin.com/api/integration/v1/me
curl -s -H "Authorization: Bearer $KEY" "https://booking.chaithanin.com/api/integration/v1/units?project=MARINA%20GOLDEN%20BAY%20VICTORIA&statusCode=AVAILABLE&limit=5"
curl -s -H "Authorization: Bearer $KEY" "https://booking.chaithanin.com/api/integration/v1/events?since=2026-09-01T00:00:00Z&limit=10"
```
