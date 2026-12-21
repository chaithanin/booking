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
| `read:quotations:pii` | เพิ่ม `customer` (ชื่อผู้ติดต่อ) ใน `/quotations` | ไม่รวมอีเมล/เบอร์ (ค่าเริ่มต้นไม่เปิด) |
| `read:agency-users` | `/agency-users`, `/agency-users/{userId}` | บัญชีเอเจนซี่ที่ผูกรหัสแล้ว + โครงการที่มีสิทธิ์ ไม่มีรหัสผ่าน/อีเมล/ข้อมูลลูกค้า (ค่าเริ่มต้นไม่เปิด — เลือกให้คีย์ของ Agency Care เอง) |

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
`since` (createdAt), `agency` (ชื่อหรือรหัส), `project`, `page`, `limit` → `quotationNo, project, unit, date, expireDate, status, quota, agency, agencyId, salesPerson, createdBy, createdAt` (+ `customer` เมื่อคีย์มี `read:quotations:pii`)

### GET /agency-users  ← สำหรับ Marketing Materials (Agency Care)
scope `read:agency-users` · `updatedSince` (ISO — นับทั้งการแก้บัญชีและการแก้สิทธิ์โครงการ), `page`, `limit` (สูงสุด 200)

ส่งเฉพาะบัญชีที่ติ๊ก **Agency** และมี **รหัสเอเจนซี่** (`agencyCode` = `Agency.code` ของ Agency Care — ผู้ดูแลตั้งที่ Users → บัญชี) บัญชีพนักงานไม่ถูกส่ง

```json
{ "ok": true, "version": "v1", "page": 1, "limit": 100, "total": 41, "pages": 1,
  "data": [ { "userId": "agency_a", "name": "Agency A", "agencyCode": "AG-0123", "active": true,
              "status": "active", "suspendedAt": null, "updatedAt": "2026-12-10T08:00:00.000Z",
              "projects": [ { "key": "loveit", "code": "LOVEIT", "name": "Project LOVEIT", "status": "active" } ] } ] }
```

- `projects` = สิทธิ์เอเจนซี่ที่ `active` เรียงตาม `key` · `key` คือคีย์สั้นในตารางสิทธิ์ (loveit, marina …) · `code` คือ `Project.code` ของ Booking — เป็น `null` ถ้าจับคู่กับโครงการในระบบไม่ได้ (ไม่เดารหัส)
- `active` = `false` และ `status` = `"suspended"` เมื่อ Admin ระงับบัญชีชั่วคราว (`suspendedAt` = เวลาที่ระงับ) — บัญชีที่ถูกระงับล็อกอินไม่ได้ ข้อมูลอื่นยังอยู่ · การระงับ/เปิดคืนนับเป็นการแก้บัญชี จึงติดมากับ `updatedSince`
- บัญชีที่ถูกลบจะหายจากรายการ — ผู้เรียกที่ซิงก์ต้องถือว่า "ไม่อยู่ในรายการเต็ม = ปิด" เมื่อดึงรายการเต็ม (ไม่ใส่ `updatedSince`)
- ไม่ส่ง: รหัสผ่าน อีเมล เบอร์ ข้อมูลลูกค้า ใบเสนอราคา

### GET /agency-users/{userId}
รูปแบบเดียวกับหนึ่งรายการข้างต้น · 404 ถ้าไม่ใช่บัญชีเอเจนซี่ที่ผูกรหัสแล้ว (ไม่บอกว่ามีบัญชีพนักงานชื่อนี้)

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

## 6. งานซิงก์ยอดขายอัตโนมัติ (ไม่ต้องแก้โค้ด Agency Care)

`scripts/sync-agency-care.mjs` ดึง `GET /agencies/sales` จาก Booking แล้วอัปเดตยอดขายของแต่ละเอเจนซี่ใน Agency Care
ผ่าน API ปกติของ Agency Care (`POST /api/auth/login`, `GET /api/agencies`, `PATCH /api/agencies/:id`) ด้วยผู้ใช้ role admin/closer
→ ฝั่ง Agency Care **ไม่ต้อง deploy หรือแก้อะไร** ใช้ revision ที่รันอยู่ได้เลย

ฟิลด์ที่อัปเดต (เฉพาะเมื่อค่าเปลี่ยน): `totalUnitsSold`, `lastUnitsSold` (ขายใน 30 วัน), `lastSaleDate`, `sellsOurProjects`, `mainProjects`
จับคู่ด้วยค่า Agency ที่เซลส์กรอกใน Booking ↔ `code` แล้ว `name` ของ Agency Care (ไม่สนตัวพิมพ์ใหญ่/เล็ก) — ที่จับคู่ไม่ได้จะพิมพ์รายชื่อไว้ใน log

รันทดสอบก่อน (ไม่เขียนอะไร):
```bash
BOOKING_API_KEY=bk_live_… AGENCY_CARE_URL=https://agency-care-oohrdxzlwq-df.a.run.app \
AGENCY_CARE_EMAIL=<email admin/closer> AGENCY_CARE_PASSWORD='<password>' DRY_RUN=1 node scripts/sync-agency-care.mjs
```

### ตั้งเป็น Cloud Run Job + Cloud Scheduler (โปรเจกต์ ctn-booking — ใช้ image ของ Booking ที่ build อยู่แล้ว)

```bash
gcloud config set project ctn-booking
REGION=asia-southeast1
SA=booking-run@ctn-booking.iam.gserviceaccount.com
IMAGE=asia-southeast1-docker.pkg.dev/ctn-booking/booking/booking:latest

# 1) เก็บความลับ (ใส่ค่าจริงแทน …) — API key จากหน้า Integrations, บัญชี Agency Care role admin/closer
printf '%s' 'bk_live_…'        | gcloud secrets create booking-integration-key --data-file=-
printf '%s' 'closer@example.com' | gcloud secrets create agency-care-sync-email --data-file=-
printf '%s' '…password…'        | gcloud secrets create agency-care-sync-password --data-file=-
for s in booking-integration-key agency-care-sync-email agency-care-sync-password; do
  gcloud secrets add-iam-policy-binding $s --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor
done

# 2) สร้าง Job (รันครั้งละไม่กี่วินาที)
gcloud run jobs create agency-care-sync --region=$REGION --image=$IMAGE \
  --command=node --args=scripts/sync-agency-care.mjs \
  --service-account=$SA --max-retries=1 --task-timeout=5m \
  --set-env-vars=BOOKING_API_URL=https://booking.chaithanin.com,AGENCY_CARE_URL=https://agency-care-oohrdxzlwq-df.a.run.app \
  --set-secrets=BOOKING_API_KEY=booking-integration-key:latest,AGENCY_CARE_EMAIL=agency-care-sync-email:latest,AGENCY_CARE_PASSWORD=agency-care-sync-password:latest

# 3) รันทดสอบครั้งแรกแบบ dry-run แล้วดู log
gcloud run jobs execute agency-care-sync --region=$REGION --wait --update-env-vars=DRY_RUN=1
gcloud logging read 'resource.type="cloud_run_job" AND resource.labels.job_name="agency-care-sync"' --limit=30 --format='value(textPayload)'

# 4) เปิดใช้จริง + ตั้งเวลาทุก 15 นาที
gcloud run jobs update agency-care-sync --region=$REGION --remove-env-vars=DRY_RUN
gcloud services enable cloudscheduler.googleapis.com
gcloud projects add-iam-policy-binding ctn-booking --member="serviceAccount:$SA" --role=roles/run.invoker
gcloud scheduler jobs create http agency-care-sync-15m --location=$REGION --schedule='*/15 * * * *' --time-zone='Asia/Bangkok' \
  --http-method=POST \
  --uri="https://$REGION-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/ctn-booking/jobs/agency-care-sync:run" \
  --oauth-service-account-email=$SA
```
เปลี่ยนความถี่: `gcloud scheduler jobs update http agency-care-sync-15m --location=$REGION --schedule='0 * * * *'`
หยุดชั่วคราว: `gcloud scheduler jobs pause agency-care-sync-15m --location=$REGION` (resume เพื่อเปิดใหม่)
อัปเดต image หลัง Booking deploy ใหม่: `gcloud run jobs update agency-care-sync --region=$REGION --image=$IMAGE` (tag latest ชี้ build ล่าสุดเสมอ)

## 7. SSO ไป Agency Care (Marketing Materials)

เอเจนซี่ที่ล็อกอิน Booking อยู่แล้วเข้า Agency Care โดยไม่ต้องมีรหัสผ่านอีกชุด — `POST /api/sso/agency-care/ticket` (ใช้ JWT เข้าสู่ระบบของ Booking ตามปกติ ไม่ใช่ API key)

- ต้องเป็นบัญชี **Agency** ที่ผูก `agencyCode` แล้ว (ตรวจจากฐานข้อมูลสดทุกครั้ง) ไม่งั้น 403 · 429 ถ้าขอเกิน 10 ครั้ง/นาที/บัญชี · **503 ถ้ายังไม่ได้ตั้งค่า (ปิดอยู่เป็นค่าเริ่มต้น)**
- ตอบ `{ ticket, expiresAt, redirectUrl }` — ตั๋วเป็น JWT ES256 อายุ 60 วินาที ใช้ได้ครั้งเดียว: `iss=booking.chaithanin.com`, `aud=agency-care`, `sub` = username, `agc` = รหัสเอเจนซี่, `jti` = เลขสุ่ม, `iat`, `exp` · ไม่มีอีเมล/เบอร์/รหัสผ่าน
- `redirectUrl` = `AGENCY_CARE_SSO_URL#ticket=<ตั๋ว>` — ตั๋วอยู่ใน fragment เพื่อไม่เข้า log/Referer
- ฝั่ง Agency Care แลกตั๋วที่ `POST /api/auth/sso/booking/exchange` ตรวจลายเซ็นด้วย public key, `iss`/`aud`/`exp`, และ `jti` ที่ไม่เคยใช้ — ไม่สร้างบัญชีเองจากตั๋ว

ตัวแปรสภาพแวดล้อม (Cloud Run ของ Booking): `SSO_PRIVATE_KEY` (PEM ของคีย์ EC P-256, ใส่ใน Secret Manager), `SSO_KEY_ID` (ค่าเริ่มต้น `booking-1`), `AGENCY_CARE_SSO_URL` (ต้องเป็น https) · ไม่ตั้ง = endpoint ตอบ 503 และไม่มีผลกับส่วนอื่นของ Booking

สร้างคู่คีย์: `openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out sso-private.pem && openssl pkey -in sso-private.pem -pubout -out sso-public.pem` — private ไป Booking เท่านั้น (Secret Manager), public ไป Agency Care (`BOOKING_SSO_PUBLIC_KEY`) แล้วลบไฟล์ private ออกจากเครื่องที่สร้าง

## 8. กิจกรรมเอเจนซี่และผลอนุมัติส่วนลด

event `agency.*` (ล็อกอิน, ดาวน์โหลด price list, ใบเสนอราคา, คำขอส่วนลด) ส่งผ่าน webhook เดียวกับ `booking.status_changed`
และ Agency Care ส่งผลอนุมัติส่วนลดกลับที่ `POST /api/integrations/agency-care/discount-decisions` — รายละเอียดที่ [`agency-activity-events.md`](agency-activity-events.md)
