# กิจกรรมเอเจนซี่ + ผลอนุมัติส่วนลด (Booking ⇄ Agency Care)

อัปเดต 2026-12-19 · สัญญา (contract) ระหว่าง `booking` กับ `agency-care` สำหรับ BK-06 ถึง BK-09 / AC-01 ถึง AC-07
ดู requirement ทั้งหมดที่ [`agency-quotation-discount-requirements.md`](agency-quotation-discount-requirements.md)

```
Booking ── agency.* events (webhook เดิม) ───────────────▶ Agency Care   (BK-08 → AC-01, AC-04..AC-07)
Booking ◀── POST /api/integrations/agency-care/discount-decisions ── Agency Care   (AC-03 → BK-07)
```

ชื่อฟิลด์ทั้งหมดในเอกสารนี้เป็นสัญญา ห้ามเปลี่ยนโดยไม่แจ้งอีกฝั่ง (เพิ่มฟิลด์ใหม่ได้ ปลายทางต้องไม่พังเมื่อเจอฟิลด์ที่ไม่รู้จัก)

## 1. Booking → Agency Care: event กิจกรรมเอเจนซี่

ส่งผ่าน **คิว webhook เดิม** (ตาราง `WebhookDelivery`, `server/lib/webhooks.ts`) — URL, secret, ลายเซ็น และ retry ชุดเดียวกับ `booking.status_changed`

| หัวข้อ | ค่า |
| --- | --- |
| ปลายทาง | `AGENCY_CARE_WEBHOOK_URL` (POST JSON) |
| Headers | `X-Booking-Event-Id` (= `id`), `X-Booking-Timestamp` (วินาที unix), `X-Booking-Signature` |
| ลายเซ็น | `v1=<hex HMAC-SHA256(AGENCY_CARE_WEBHOOK_SECRET, "<timestamp>.<raw body>")>` |
| Retry | backoff 1, 5, 15, 60, 360 นาที สูงสุด 10 ครั้ง (ตอบ 2xx = สำเร็จ) |
| ใครถูกส่ง | เฉพาะบัญชีเอเจนซี่ล้วน (`isAgency && !isAdmin` ตามฐานข้อมูลสด) |
| ข้อมูลลูกค้า | `customerName` เท่านั้น ไม่มีเบอร์โทร/อีเมล/รหัสลูกค้า |

ปลายทาง **ต้องกันซ้ำด้วย `id`** (event อาจถูกส่งซ้ำเมื่อ retry หรือแอดมินกด retry) ส่ง event ไม่สำเร็จไม่ทำให้ action ของเอเจนซี่ล้ม
ออเดอร์ไม่มี event ใหม่ — ใช้ `booking.status_changed` เดิม (`byUser.isAgency`, `agency`) ตาม [`integration-api.md`](integration-api.md)

### Envelope (ทุก event)

```json
{
  "id": "login:agency_a:1797649200000",
  "type": "agency.login",
  "version": 1,
  "source": "booking.chaithanin.com",
  "occurredAt": "2026-12-19T03:00:00.000Z",
  "agency": "AG-0123",
  "byUser": { "id": "agency_a", "name": "Agency A", "isAgency": true }
}
```

- `agency` = `User.agencyCode` (รหัส `Agency.code` ของ Agency Care) ถ้ายังไม่ผูกรหัสจะเป็นชื่อบัญชี (`User.name`)
- `byUser.id` = username ใน Booking (ตรงกับ `userId` ของ `GET /api/integration/v1/agency-users`)

### ชนิด event

| `type` | ส่งเมื่อ | `id` | ฟิลด์เพิ่มจาก envelope |
| --- | --- | --- | --- |
| `agency.login` | ล็อกอินสำเร็จ | `login:<userId>:<unix-ms>` | — |
| `agency.pricelist_downloaded` | กด Download PDF / Print ในหน้า Price List & Matrix หรือปุ่ม Print Price List & Matrix Report | `pl:<userId>:<unix-ms>` | `project`, `format` |
| `agency.quotation_issued` | บันทึกใบเสนอราคาสำเร็จ (ราคามาตรฐาน หรือจากส่วนลดที่อนุมัติ) | `quo:<quotationNo>` | `quotationNo`, `project`, `room`, `quota`, `price`, `discount`, `customerName`, `discountRequestId` |
| `agency.quotation_downloaded` | ดาวน์โหลด PDF หรือกด Print ใบเสนอราคา | `quodl:<quotationNo>:<unix-ms>` | `quotationNo`, `project`, `room`, `quota`, `price`, `discount`, `customerName`, `format` |
| `agency.discount_requested` | กด Request Discount (ส่วนลดที่ขอ > 0) | `qreq:<requestId>` | `requestId`, `quotationNo`, `project`, `room`, `quota`, `price`, `requestedDiscount`, `customerName` |
| `agency.account_suspended` | Admin ระงับบัญชีเอเจนซี่ (C-07) | `acsus:<userId>:<unix-ms>` | `by` (`{ id, name }` ของ Admin), `reason` |
| `agency.account_reactivated` | Admin เปิดบัญชีเอเจนซี่คืน (C-07) | `acreact:<userId>:<unix-ms>` | `by`, `reason` (= `null`) |

`agency.account_*` ไม่ใช่ "กิจกรรม" ของเอเจนซี่ (ไม่นับในรายงาน) — `byUser` คือบัญชีเอเจนซี่ที่ถูกระงับ/เปิดคืน ไม่ใช่ Admin ที่กด

ความหมายของฟิลด์:

| ฟิลด์ | ชนิด | ความหมาย |
| --- | --- | --- |
| `project` | string | ชื่อโครงการตาม Booking (`Room.project`) · price list ที่มีหลายโครงการคั่นด้วย `, ` |
| `format` | `"pdf"` \| `"print"` | ดาวน์โหลดไฟล์ หรือสั่งพิมพ์ |
| `quotationNo` | string | เลขใบเสนอราคาตามที่บันทึก (เช่น `No. LV0019122612`) ตรงกับ `GET /api/integration/v1/quotations` |
| `room` | string | รหัสห้อง (`Room.room`) |
| `quota` | string | `FQ` / `TQ` / `TC` (แปลงจาก Foreigner / Thai / Thai Company) |
| `price` | number | ราคามาตรฐานตามโควตา (บาท, ก่อนส่วนลด) อ่านจากตารางห้องของ Booking · 0 ถ้าหาห้องไม่เจอ |
| `discount` | number | 0 = ราคามาตรฐาน, > 0 = ส่วนลดที่อนุมัติแล้วซึ่งอยู่ในใบ |
| `discountRequestId` | string \| null | คำขอส่วนลดที่ใช้ออกใบนี้ (null = ราคามาตรฐาน) |
| `requestId` | string | id ของคำขอ (`QuotationRequest.id` เช่น `QT-20261219-0001`) — ใช้ตอนส่งผลอนุมัติกลับ |
| `requestedDiscount` | number | ส่วนลดที่ขอ (บาท, 1..100,000) |
| `customerName` | string | ชื่อลูกค้าที่เอเจนซี่กรอก |

ตัวอย่าง `agency.discount_requested`:

```json
{
  "id": "qreq:QT-20261219-0001", "type": "agency.discount_requested", "version": 1,
  "source": "booking.chaithanin.com", "occurredAt": "2026-12-19T03:05:00.000Z",
  "agency": "AG-0123", "byUser": { "id": "agency_a", "name": "Agency A", "isAgency": true },
  "requestId": "QT-20261219-0001", "quotationNo": "No. LV0019122612", "project": "Project LOVEIT",
  "room": "A1203", "quota": "FQ", "price": 3500000, "requestedDiscount": 30000, "customerName": "John Smith"
}
```

## 2. Agency Care → Booking: ผลอนุมัติส่วนลด

```
POST https://booking.chaithanin.com/api/integrations/agency-care/discount-decisions
Content-Type: application/json
X-AgencyCare-Event-Id:  <ตรงกับ body.id>
X-AgencyCare-Timestamp: <วินาที unix, ต่างจากเวลา Booking ไม่เกิน ±5 นาที>
X-AgencyCare-Signature: v1=<hex HMAC-SHA256(AGENCY_CARE_WEBHOOK_SECRET, "<timestamp>.<raw body>")>
```

ใช้ secret ชุดเดียวกับ webhook ขาออก และสูตรลายเซ็นเดียวกัน (เซ็นบน body ดิบทุกไบต์ที่ส่งจริง)

```json
{
  "id": "dec-8f2c1a",
  "requestId": "QT-20261219-0001",
  "decision": "adjusted",
  "approvedDiscount": 20000,
  "reason": "ปรับตามนโยบายโปรโมชันเดือนนี้",
  "decidedBy": { "id": "ac-user-7", "name": "Khun Approver" },
  "decidedAt": "2026-12-19T04:00:00Z"
}
```

| ฟิลด์ | บังคับ | กติกา |
| --- | --- | --- |
| `id` | ✓ | id ของการตัดสิน (ไม่ซ้ำ) — ใช้กันซ้ำ |
| `requestId` | ✓ | `requestId` จาก `agency.discount_requested` |
| `decision` | ✓ | `approved` / `rejected` / `adjusted` |
| `approvedDiscount` | adjusted ✓ | จำนวนเต็ม 1..100,000 · `approved` ไม่ต้องส่ง (ถ้าส่งต้องเท่ากับที่ขอ ไม่งั้นใช้ `adjusted`) · `rejected` ไม่สนค่านี้ |
| `reason` | | ข้อความไม่เกิน 1,000 ตัวอักษร เอเจนซี่เห็นใน Booking |
| `decidedBy` | ✓ | `{ id, name }` ของผู้อนุมัติใน Agency Care (บันทึกใน auditLog) |
| `decidedAt` | | ISO date (ไม่ส่ง = เวลาที่ Booking ได้รับ) |

คำตอบ:

| HTTP | ความหมาย | body |
| --- | --- | --- |
| 200 | บันทึกแล้ว หรือเคยได้รับ `id` นี้แล้ว (`duplicate: true`) | `{ ok, duplicate, requestId, status, approvedDiscount }` |
| 400 | body ไม่ถูกต้อง หรือ `X-AgencyCare-Event-Id` ≠ `id` | `{ error }` |
| 401 | ไม่มี/ลายเซ็นผิด หรือ timestamp เกิน ±5 นาที | `{ error }` |
| 404 | ไม่รู้จัก `requestId` | `{ error, code: "REQUEST_NOT_FOUND" }` |
| 409 | คำขอไม่ใช่ `pending` แล้ว (ตัดสินไปแล้วทางอื่น) หรือ `id` นี้เคยใช้กับคำขออื่น | `{ error, code: "REQUEST_NOT_PENDING" \| "EVENT_ID_REUSED", status? }` |
| 429 | ลายเซ็นผิดเกิน 20 ครั้ง/นาที/IP | `{ error, retryAfterSec }` |
| 503 | Booking ยังไม่ได้ตั้ง `AGENCY_CARE_WEBHOOK_SECRET` | `{ error }` |

- **ส่งซ้ำได้ปลอดภัย**: ส่ง `id` เดิมซ้ำ (เช่น timeout แล้ว retry) ได้ 200 เหมือนครั้งแรก ไม่เขียนซ้ำ — retry เฉพาะ 5xx/429/network error, 4xx ไม่ต้อง retry
- ผู้ใช้ที่มีสิทธิ์ `quotation.approve` ใน Booking ยังอนุมัติจากหน้า Quotation Approvals ได้เหมือนเดิม ใครตัดสินก่อนได้ก่อน อีกทางจะได้ 409
- คำตอบไม่มีข้อมูลลูกค้า

## 3. สิ่งที่เอเจนซี่เห็นใน Booking (BK-06, BK-07)

- ช่อง **Request Discount** ในหน้าสร้างใบเสนอราคา (สูงสุด 100,000 บาท) → ปุ่ม Request Discount สร้างคำขอสถานะ `pending` ใบเสนอราคายังเป็นราคามาตรฐาน
- เมนู Quotation List → แท็บ **Discount Requests**: สถานะ รออนุมัติ / อนุมัติ / ปรับตัวเลข / ไม่อนุมัติ พร้อมส่วนลดที่อนุมัติและเหตุผล
- สถานะ `approved` / `adjusted` → ปุ่ม **Issue quotation** ออกใบที่มีส่วนลดที่อนุมัติ (ล็อกห้อง โควตา ชื่อลูกค้า และส่วนลดตามคำขอ) ได้ **ครั้งเดียว** แล้วดาวน์โหลด/พิมพ์ได้
- เซิร์ฟเวอร์ตรวจซ้ำทุกครั้ง: คำขอเป็นของเอเจนซี่คนนั้น · อนุมัติแล้ว · ยังไม่ถูกใช้ · ส่วนลด = ที่อนุมัติ · โครงการ/ห้อง/โควตา/ชื่อลูกค้าตรงกับคำขอ → ผูก `usedQuotationNo` กับคำขอ
- เอเจนซี่ใส่ส่วนลดเองโดยไม่มีคำขอที่อนุมัติยังถูกปฏิเสธเหมือนเดิม (`403 AGENCY_DISCOUNT_NEEDS_APPROVAL`, BK-05)

## 4. BK-09

Booking ไม่มีแดชบอร์ดหรือรายงานกิจกรรมของเอเจนซี่ — ทุกอย่างส่งเข้า Agency Care (AC-04 ถึง AC-07) แอดมิน Booking ดูได้แค่สถานะคิวส่งที่ `GET /api/admin/webhooks/deliveries`
