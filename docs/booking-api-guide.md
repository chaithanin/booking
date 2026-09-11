# Chaithanin Booking API — คู่มือเชื่อมต่อสำหรับระบบอื่น

คู่มือสำหรับทีมพัฒนาระบบอื่นที่ต้องการดึงข้อมูลห้อง สถานะการขาย และยอดเอเจนซี่จากระบบ Booking
อ่านอย่างเดียว ผ่าน HTTPS ด้วย API key

| | |
| --- | --- |
| Base URL | `https://booking.chaithanin.com/api/integration/v1` |
| Auth | `Authorization: Bearer bk_live_…` |
| Format | JSON · read-only · UTF-8 |
| Rate limit | 600 คำขอ / นาที / คีย์ |

**สารบัญ:** [เริ่มใช้งาน](#1-เริ่มใช้งาน) · [คีย์และ scope](#2-คีย์และ-scope) · [Endpoints](#3-endpoints) ·
[สถานะและโควตา](#4-สถานะและโควตา) · [ดึงต่อเนื่อง](#5-ดึงต่อเนื่อง) · [ข้อผิดพลาด](#6-ข้อผิดพลาด) ·
[โค้ดตัวอย่าง](#7-โค้ดตัวอย่าง) · [ข้อตกลงการใช้งาน](#8-ข้อตกลงการใช้งาน)

---

## 1. เริ่มใช้งาน

การเชื่อมต่อเป็นทางเดียว: ระบบของคุณเรียก HTTP GET มาที่ Booking เท่านั้น ไม่ต้องเปิด endpoint
ไม่ต้องแชร์ secret กลับ และไม่ต้องแก้อะไรในระบบ Booking

### ขั้นที่ 1 — ขอ API key

แจ้งผู้ดูแลระบบ Booking ว่าต้องการคีย์สำหรับระบบอะไร และต้องใช้ข้อมูลส่วนไหน
ผู้ดูแลสร้างคีย์ที่เมนู Integrations แล้วส่งให้ครั้งเดียว

### ขั้นที่ 2 — ทดสอบว่าคีย์ใช้ได้

```bash
# ไม่ต้องใช้คีย์ — เช็คว่า API ออนไลน์
curl -s https://booking.chaithanin.com/api/integration/v1/health

# ใช้คีย์ — ตอบกลับชื่อคีย์และ scope ที่ได้รับ
curl -s -H "Authorization: Bearer $BOOKING_API_KEY" \
  https://booking.chaithanin.com/api/integration/v1/me
```

### ขั้นที่ 3 — ดึงข้อมูลชุดแรก

เริ่มจาก `/projects` เพื่อดูว่ามีโครงการอะไรและชื่อสะกดอย่างไร แล้วค่อยดึง `/units` ของโครงการนั้น

```bash
curl -s -H "Authorization: Bearer $BOOKING_API_KEY" \
  "https://booking.chaithanin.com/api/integration/v1/units?project=MARINA%20GOLDEN%20BAY%20VICTORIA&statusCode=AVAILABLE&limit=5"
```

### ขั้นที่ 4 — ตั้งรอบดึงข้อมูล

อย่าดึงทั้งหมดทุกครั้ง ใช้ `updatedSince` กับ `/units` หรือ `cursor` กับ `/events`
เพื่อดึงเฉพาะที่เปลี่ยน — ดูหัวข้อ [ดึงต่อเนื่อง](#5-ดึงต่อเนื่อง)

---

## 2. คีย์และ scope

คีย์มีรูปแบบ `bk_live_` ตามด้วยอักขระสุ่ม 43 ตัว ส่งไปกับทุกคำขอด้วย header
`Authorization: Bearer <key>` หรือ `X-API-Key: <key>` ก็ได้

> **คีย์แสดงครั้งเดียว** ระบบ Booking เก็บเฉพาะค่า SHA-256 ของคีย์ไว้ กู้คืนไม่ได้
> ถ้าทำหาย ต้องขอคีย์ใหม่และเพิกถอนอันเก่า
>
> เก็บคีย์ใน secret manager หรือ environment variable ของระบบคุณ **ห้าม commit ลง git**
> และห้ามใส่ในโค้ดฝั่ง browser เพราะคีย์หนึ่งใบเห็นข้อมูลทั้งระบบตาม scope ที่ได้รับ

แต่ละคีย์ถูกจำกัดด้วย scope — ขอเฉพาะที่ระบบคุณต้องใช้จริง

| Scope | เปิดให้ใช้ | หมายเหตุ |
| --- | --- | --- |
| `read:projects` | `/me`, `/projects` | ควรขอทุกคีย์ เพราะ `/me` ใช้ตรวจสุขภาพการเชื่อมต่อ |
| `read:units` | `/units`, `/units/{project}/{unit}` | ไม่มีชื่อหรือเบอร์โทรลูกค้า |
| `read:units:pii` | เพิ่ม `customer`, `mobile`, `payment` ใน `/units` | ข้อมูลส่วนบุคคล ค่าเริ่มต้นไม่เปิด ให้เฉพาะระบบที่จำเป็นจริง |
| `read:events` | `/events` | ทุกการเปลี่ยนสถานะห้อง ใช้ซิงก์ยอดขาย |
| `read:agencies` | `/agencies/sales` | ยอดขายสรุปต่อเอเจนซี่ |
| `read:quotations` | `/quotations` | ใบเสนอราคา |

---

## 3. Endpoints

ทุก endpoint เป็น `GET` และตอบ `{ "ok": true, "version": "v1", … }` เสมอเมื่อสำเร็จ
endpoint ที่คืนรายการยาวรองรับ `page` และ `limit` (สูงสุด 500 ค่าเริ่มต้น 100)

### `GET /health` — ไม่ต้องใช้คีย์

ตรวจว่า API ออนไลน์ ใช้กับ uptime monitor ได้

```json
{ "ok": true, "version": "v1", "source": "booking", "time": "2026-09-11T08:30:00.000Z" }
```

### `GET /me` — `read:projects`

ยืนยันว่าคีย์ใช้ได้ และดูว่าคีย์นี้ได้ scope อะไรบ้าง เรียกตอนเริ่มระบบเพื่อ fail fast

```json
{ "ok": true, "key": { "id": "…", "name": "Agency Care", "scopes": ["read:projects", "read:units"] } }
```

### `GET /projects` — `read:projects`

รายชื่อโครงการพร้อมอาคารและจำนวนห้องแยกตามสถานะ
ใช้ชื่อจากช่อง `name` เป็นค่าพารามิเตอร์ `project` ใน endpoint อื่น

```json
{ "ok": true, "data": [
  { "name": "MARINA GOLDEN BAY VICTORIA", "code": "MARGOLBAYVIC", "type": "Condo", "status": "active",
    "buildings": [ { "name": "MGB", "code": "MGB", "floorsCount": 45 } ],
    "units": { "total": 702, "available": 172, "holding": 0, "reserved": 62,
               "booked": 0, "sold": 468, "blocked": 0, "inactive": 7, "maintenance": 0 } }
] }
```

### `GET /units` — `read:units`

รายการห้องพร้อมราคา สถานะ และผู้ขาย นี่คือ endpoint หลักที่ระบบส่วนใหญ่ใช้

| พารามิเตอร์ | ตัวอย่าง | ความหมาย |
| --- | --- | --- |
| `project` | `Project LOVEIT` | ชื่อโครงการจาก `/projects` |
| `building` | `APOLLO` | ชื่ออาคาร |
| `floor` | `8` | ชั้น |
| `unit` | `A101` | รหัสห้องแบบตรงตัว |
| `statusCode` | `AVAILABLE` | สถานะกลาง — ใช้ตัวนี้ ไม่ใช่ `status` |
| `quota` | `FQ` | โควตา TC / TQ / FQ |
| `agency` | `Promistar` | ค้นหาบางส่วนของชื่อหรือรหัสเอเจนซี่ |
| `updatedSince` | `2026-09-01T00:00:00Z` | เฉพาะห้องที่เปลี่ยนหลังเวลานี้ (ISO 8601) |
| `page` · `limit` | `1` · `100` | แบ่งหน้า สูงสุด 500 ต่อหน้า |

```json
{ "ok": true, "page": 1, "limit": 100, "total": 702, "pages": 8, "data": [
  { "project": "MARINA GOLDEN BAY VICTORIA", "building": "MGB", "floor": "6", "unit": "601",
    "status": "Booked", "statusCode": "SOLD", "type": "1 Bedroom", "size": 28.7,
    "view": "Pattaya View", "direction": "",
    "price": { "tc": 2990000, "fq": 3229200, "tq": 2990000 }, "quota": "TC",
    "agency": "AG-001", "sale": "MS MARINA GAVVA", "bookingRef": "",
    "bookingTime": "2024-12-14T00:00:00.000Z", "updatedAt": "2026-09-10T09:40:00.000Z", "version": 3 }
] }
```

`version` เพิ่มขึ้นทุกครั้งที่ห้องถูกแก้ ใช้ตรวจว่าข้อมูลที่คุณเก็บไว้เก่ากว่าหรือยัง

### `GET /units/{project}/{unit}` — `read:units`

ห้องเดียว ใช้ตอนผู้ใช้เปิดดูรายละเอียด ตอบ 404 ถ้าไม่พบ
ต้อง URL-encode ชื่อโครงการที่มีช่องว่าง

```
GET /units/MARINA%20GOLDEN%20BAY%20VICTORIA/601
```

### `GET /events` — `read:events`

ทุกการเปลี่ยนสถานะห้อง เรียงจากเก่าไปใหม่ — จอง ยกเลิก หมดเวลา หรือแก้ในหน้าจัดการ
ใช้เมื่อระบบคุณต้องรู้ว่า "เกิดอะไรขึ้น" ไม่ใช่แค่ "ตอนนี้เป็นอย่างไร"

| พารามิเตอร์ | ความหมาย |
| --- | --- |
| `since` | ISO 8601 — ใช้ครั้งแรกครั้งเดียว |
| `cursor` | ค่า `nextCursor` จากรอบก่อน — ใช้ทุกรอบถัดไป |
| `project` · `limit` | กรองโครงการ · สูงสุด 500 |

```json
{ "ok": true, "count": 1, "hasMore": false, "nextCursor": "log:cmtuzggky00097dq2ttza7amg", "data": [
  { "id": "log:cmtuzggky00097dq2ttza7amg", "type": "booking.status_changed",
    "occurredAt": "2026-09-10T03:45:40.120Z", "project": "MARINA GOLDEN BAY VICTORIA",
    "room": { "code": "927", "building": "MGB", "floor": "9", "type": "1 Bedroom", "sizeValue": 35 },
    "fromStatus": "Available", "toStatus": "Booked",
    "fromStatusCode": "AVAILABLE", "toStatusCode": "SOLD", "sale_effect": 1,
    "quota": "FQ", "price": 3500000, "bookingRef": "BK-0001",
    "agency": "AG-001", "sale": "Anna" }
] }
```

* `id` ไม่ซ้ำและคงที่ — เก็บ `id` ที่ประมวลผลแล้วไว้ กันนับซ้ำเมื่อ job รันทับกัน
* `sale_effect` คือ `+1` เมื่อห้องเข้าสถานะขายแล้ว `-1` เมื่อออกจากสถานะขายแล้ว และ `0`
  เมื่อไม่กระทบยอด (จอง/รอชำระ) บวกสะสมต่อเอเจนซี่ได้ตรงๆ
* `agency` คือค่าที่เซลส์กรอกตอนจอง อาจเป็นรหัสหรือชื่อ — ระบบคุณต้องจับคู่กับทะเบียนของตัวเองแบบยืดหยุ่น

### `GET /agencies/sales` — `read:agencies`

ยอดขายสรุปต่อเอเจนซี่ คำนวณจากสถานะห้องปัจจุบัน ใช้แทน `/events` ได้ถ้าต้องการแค่ยอดรวม
และไม่อยากเก็บ event เอง พารามิเตอร์: `since`, `project`, `agency`

```json
{ "ok": true, "count": 12, "data": [
  { "agency": "AG-001", "sold": 14, "booked": 1, "reserved": 2, "holding": 0,
    "salesValue": 48200000, "lastSaleAt": "2026-09-01T04:12:00.000Z",
    "projects": { "MARINA GOLDEN BAY VICTORIA": 9, "Project LOVEIT": 5 } }
] }
```

### `GET /quotations` — `read:quotations`

ใบเสนอราคา พารามิเตอร์: `since`, `agency`, `project`, `page`, `limit`
แต่ละรายการมี `quotationNo`, `project`, `unit`, `date`, `expireDate`, `status`, `quota`,
`agency`, `salesPerson`, `createdAt`

---

## 4. สถานะและโควตา

### สถานะห้อง

ทุกห้องมีสองค่า: `status` คือคำที่เซลส์เห็นในหน้าจอ และ `statusCode` คือรหัสกลางที่คงที่
**ให้ระบบของคุณใช้ `statusCode`** เพราะคำในหน้าจออาจเปลี่ยนตามการใช้งาน

| statusCode | status | ความหมาย |
| --- | --- | --- |
| `AVAILABLE` | Available | ว่าง ขายได้ |
| `HOLDING` | Pending | เซลส์กันห้องไว้ชั่วคราว หมดอายุเองใน 10 นาที |
| `RESERVED` | Reserved | จองแล้ว รอเอกสาร |
| `BOOKED` | Waiting Payment | ทำรายการจองแล้ว รอชำระเงิน |
| `SOLD` | Booked | ขายแล้ว นับเป็นยอดขาย |
| `BLOCKED` | — | กันไว้ ไม่เปิดขาย |
| `NO_ACTIVE` | — | ห้องที่ยังไม่เปิดขายในรอบนี้ |
| `MAINTENANCE` | — | ปิดปรับปรุง |

> **ระวังคำว่า Booked** ในช่อง `status` คำว่า Booked หมายถึงขายแล้ว ซึ่งตรงกับ `statusCode`
> ว่า `SOLD` ส่วน `statusCode` ที่ชื่อ `BOOKED` หมายถึงรอชำระเงิน
> นี่คือเหตุผลที่ควรอ่านจาก `statusCode` อย่างเดียว

### โควตาและราคา

คอนโดในไทยจำกัดสัดส่วนผู้ถือครองต่างชาติไว้ที่ 49% ของพื้นที่ ราคาห้องจึงมีสามค่าตามประเภทผู้ซื้อ
ช่อง `quota` บอกว่าห้องนั้นถูกจองด้วยโควตาไหน

| รหัส | ผู้ซื้อ | ใช้ราคา |
| --- | --- | --- |
| `TC` | บริษัทไทย | `price.tc` |
| `TQ` | บุคคลสัญชาติไทย | `price.tq` |
| `FQ` | ชาวต่างชาติ (โควตาต่างชาติ) | `price.fq` |

บางโครงการตั้งราคาโควตาต่างชาติสูงกว่าราคาไทย เช่น LOVEIT ตั้ง `fq` สูงกว่า `tc` อยู่ 8%
ถ้าระบบคุณแสดงราคาเดียว ให้เลือกตามโควตาของลูกค้า อย่าใช้ `price.tc` กับทุกกรณี

---

## 5. ดึงต่อเนื่อง

เลือกแบบใดแบบหนึ่งตามสิ่งที่ระบบคุณต้องการ

### ต้องการสถานะล่าสุด → ใช้ `/units`

เก็บเวลาที่ดึงสำเร็จครั้งล่าสุดไว้ แล้วส่งเป็น `updatedSince` ในรอบถัดไป ดึงทุก 5–15 นาทีก็เพียงพอ

```js
// รอบแรก: ดึงทั้งหมด · รอบถัดไป: เฉพาะที่เปลี่ยน
const since = store.get("booking:lastSync") ?? "2026-01-01T00:00:00Z";
const startedAt = new Date().toISOString();

let page = 1, pages = 1;
do {
  const r = await get(`/units?updatedSince=${since}&page=${page}&limit=500`);
  await upsertUnits(r.data);
  pages = r.pages;
} while (page++ < pages);

store.set("booking:lastSync", startedAt); // เวลาก่อนเริ่มดึง กันข้อมูลตกหล่น
```

### ต้องการทุกความเคลื่อนไหว → ใช้ `/events`

ครั้งแรกใช้ `since` หลังจากนั้นใช้ `cursor` ตลอด วนจนกว่า `hasMore` จะเป็น `false`

```js
let cursor = store.get("booking:cursor");
let qs = cursor ? `cursor=${cursor}` : "since=2026-01-01T00:00:00Z";

while (true) {
  const r = await get(`/events?${qs}&limit=500`);
  for (const e of r.data) {
    if (await alreadyHandled(e.id)) continue;  // id คงที่ กันนับซ้ำ
    await applySale(e.agency, e.sale_effect, e.price);
    await markHandled(e.id);
  }
  store.set("booking:cursor", r.nextCursor);
  if (!r.hasMore) break;
  qs = `cursor=${r.nextCursor}`;
}
```

> **ทำไมต้องเก็บ cursor** ถ้าใช้ `since` ทุกรอบ เหตุการณ์ที่เกิดในวินาทีเดียวกับเวลาที่บันทึกไว้
> อาจถูกดึงซ้ำหรือตกหล่น `cursor` ชี้ตำแหน่งที่แน่นอนในลำดับเหตุการณ์ จึงไม่มีปัญหานี้

---

## 6. ข้อผิดพลาด

ทุก error ตอบเป็น JSON ที่มีช่อง `error` เสมอ

| HTTP | ความหมาย | ทำอย่างไร |
| --- | --- | --- |
| 400 | พารามิเตอร์ผิดรูปแบบ เช่น วันที่ไม่ใช่ ISO 8601 | แก้คำขอ อย่า retry |
| 401 | ไม่มีคีย์ คีย์ผิด หรือถูกเพิกถอน | ตรวจ header และติดต่อผู้ดูแล อย่า retry |
| 403 | คีย์ไม่มี scope ที่ endpoint ต้องการ (ตอบ scope ที่ต้องใช้มาด้วย) | ขอ scope เพิ่ม อย่า retry |
| 404 | ไม่พบห้องที่ระบุ | ตรวจชื่อโครงการและรหัสห้อง |
| 429 | เกิน 600 คำขอต่อนาที | รอตามค่าใน header `Retry-After` แล้วค่อยลองใหม่ |
| 5xx | ระบบ Booking ขัดข้องชั่วคราว | retry แบบ exponential backoff ไม่เกิน 3–4 ครั้ง |

---

## 7. โค้ดตัวอย่าง

ตัวอย่างครบชุดพร้อมจัดการ rate limit และแบ่งหน้า คัดลอกไปปรับใช้ได้เลย

### Node.js

```js
const BASE = "https://booking.chaithanin.com/api/integration/v1";
const KEY  = process.env.BOOKING_API_KEY;

async function get(path, tries = 3) {
  const res = await fetch(BASE + path, { headers: { Authorization: `Bearer ${KEY}` } });
  if (res.status === 429 && tries > 0) {
    const wait = Number(res.headers.get("Retry-After") ?? 5) * 1000;
    await new Promise((r) => setTimeout(r, wait));
    return get(path, tries - 1);
  }
  if (!res.ok) throw new Error(`${path} → ${res.status} ${await res.text()}`);
  return res.json();
}

// ห้องว่างทั้งหมดของโครงการหนึ่ง (ตามทุกหน้า)
async function availableUnits(project) {
  const out = [];
  for (let page = 1; ; page++) {
    const r = await get(`/units?project=${encodeURIComponent(project)}&statusCode=AVAILABLE&page=${page}&limit=500`);
    out.push(...r.data);
    if (page >= r.pages) return out;
  }
}
```

### Python

```python
import os, time, requests

BASE = "https://booking.chaithanin.com/api/integration/v1"
S = requests.Session()
S.headers["Authorization"] = f"Bearer {os.environ['BOOKING_API_KEY']}"

def get(path, tries=3):
    r = S.get(BASE + path, timeout=30)
    if r.status_code == 429 and tries:
        time.sleep(int(r.headers.get("Retry-After", 5)))
        return get(path, tries - 1)
    r.raise_for_status()
    return r.json()

def available_units(project):
    page, out = 1, []
    while True:
        r = get(f"/units?project={project}&statusCode=AVAILABLE&page={page}&limit=500")
        out += r["data"]
        if page >= r["pages"]:
            return out
        page += 1
```

### PHP

```php
$base = 'https://booking.chaithanin.com/api/integration/v1';
$key  = getenv('BOOKING_API_KEY');

function bookingGet(string $path): array {
    global $base, $key;
    $ch = curl_init($base . $path);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER     => ["Authorization: Bearer $key"],
        CURLOPT_TIMEOUT        => 30,
    ]);
    $body = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if ($code !== 200) throw new RuntimeException("$path → $code $body");
    return json_decode($body, true);
}
```

---

## 8. ข้อตกลงการใช้งาน

* **อ่านอย่างเดียว** ไม่มี endpoint ที่เขียนข้อมูลกลับ การจองและการแก้สถานะทำได้ในระบบ Booking เท่านั้น
* **หนึ่งระบบ หนึ่งคีย์** อย่าใช้คีย์ร่วมกันข้ามระบบ เพื่อให้เพิกถอนทีละระบบได้เมื่อมีปัญหา
* **อย่าดึงทั้งหมดทุกครั้ง** ใช้ `updatedSince` หรือ `cursor` เสมอ การดึง 700 ห้องทุกนาที
  ทำให้ระบบช้าและชนเพดาน 600 คำขอต่อนาที
* **เคารพ `Retry-After`** เมื่อได้ 429 ให้รอจริงตามที่บอก การ retry ทันทีจะทำให้ถูกจำกัดนานขึ้น
* **ข้อมูลลูกค้า** ถ้าคีย์ของคุณมี `read:units:pii` ชื่อและเบอร์โทรลูกค้าคือข้อมูลส่วนบุคคล
  เก็บเท่าที่จำเป็นและอย่าส่งต่อ
* **แจ้งก่อนขยายการใช้งาน** ถ้าจะเพิ่มความถี่หรือดึงข้อมูลชุดใหม่ แจ้งผู้ดูแล Booking ก่อน
  เพื่อปรับ scope และเพดานให้เหมาะสม

---

ติดปัญหาการเชื่อมต่อ ให้ส่งข้อมูลเหล่านี้มาด้วย: ชื่อคีย์ (ไม่ต้องส่งตัวคีย์),
endpoint และพารามิเตอร์ที่เรียก, รหัส HTTP และข้อความ error ที่ได้รับ, เวลาโดยประมาณที่เกิดปัญหา
