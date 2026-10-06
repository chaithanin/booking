# วิธีที่ Booking เชื่อมต่อไปดึงข้อมูลจาก Mango RE

เอกสารนี้อธิบายกลไกที่ระบบ Booking ใช้ดึงข้อมูลห้องและสถานะการขายจาก Mango RE
ทุกอย่างเป็น **ทางเดียวและอ่านอย่างเดียว**: Booking ยิง HTTP ไปหา Mango, Mango ไม่ต้องรู้จัก Booking,
และไม่มีคำขอใดที่เขียนข้อมูลกลับเข้า Mango

| | |
| --- | --- |
| ปลายทาง | `https://chaithanin.mangoanywhere.com/production.re` |
| วิธียืนยันตัวตน | ล็อกอินด้วยบัญชีผู้ใช้ Mango แล้วถือ cookie ต่อ (ไม่มี API key) |
| บริษัท | `maincode` MG1–MG6 — MG1 คือ บริษัท ไชยธนินทร์ จำกัด |
| รูปแบบข้อมูล | JSON ห่อด้วย envelope |
| ฝั่งโค้ด | `scripts/lib/mangoClient.mjs`, `scripts/lib/mangoProbe.mjs`, `scripts/lib/mangoSync.mjs` |

---

## 1. ขั้นตอนการเชื่อมต่อ

### 1.1 หน้า login เป็น Vue ไม่ใช่ฟอร์ม ASP.NET

จุดที่เสียเวลาตอนแรกคือเข้าใจผิดว่าเป็นฟอร์ม ASP.NET แล้วพยายามอ่าน `__VIEWSTATE` ซึ่งไม่มี
หน้า `Authentication/Login` เป็น Vue ที่ยิง AJAX เอง โค้ดในหน้ามีรูปแบบนี้

```js
formData: { userid: '', userpass: '', maincode: '' }
$_post(f, 'authentication/login_do', ...)
```

เราจึงตรวจด้วย `usesLoginDo(html)` (มองหาคำว่า `login_do` ในหน้า) แล้วเลือกวิธีล็อกอินให้ถูก
ถ้าเป็น deployment เก่าที่ยังเป็นฟอร์ม ASP.NET โค้ดจะถอยไปใช้ `loginForm()` เอง

### 1.2 ยิง login_do

```
POST /authentication/login_do
Content-Type: application/json
{ "userid": "<user>", "userpass": "<pass>", "maincode": "MG1" }
```

ตอบกลับเป็น envelope `{ success: true|false, error, error_type, expire_hours }`
ถ้ายิงแบบ JSON แล้วไม่ได้ envelope โค้ดจะลองซ้ำแบบ `application/x-www-form-urlencoded`

รายชื่อบริษัทฝังอยู่ในหน้า login เอง (`compData: JSON.parse(\`[...]\`)`) เราอ่านมาตรวจก่อนว่า
`maincode` ที่ตั้งไว้มีจริง จะได้ฟ้องชัดแทนที่จะล็อกอินไม่ผ่านเฉยๆ

### 1.3 เก็บ cookie เอง

Mango ผูก session ไว้กับ cookie หลายตัว (`ASP.NET_SessionId`, `mg_re_auth`, `mg_global_auth_token2`,
`re_module`) และบางตัวถูกตั้งตอน redirect 302 ไม่ใช่ตอน 200
`fetch` ของ Node ตามด้วย `redirect: "follow"` จะกลืน cookie ระหว่างทางหาย โค้ดจึงใช้
`redirect: "manual"` แล้วตาม redirect เองไม่เกิน 5 ชั้น เก็บ cookie จากทุกชั้นด้วย `CookieJar`

ทุกคำขอถัดไปแนบ header เหล่านี้

```
Cookie: <ทุกตัวที่เก็บมา>
X-Requested-With: XMLHttpRequest
Accept: application/json, text/html, */*
```

### 1.4 ตรวจว่า session ใช้ได้จริง

`login_do` ตอบ success ไม่ได้แปลว่าเรียก endpoint ข้อมูลได้ เราจึงเรียก `api/public/AuthStatus` ต่อทันที
ถ้าถูก redirect กลับหน้า login หรือได้ HTML แทน JSON แปลว่า session ไม่ผ่าน และโค้ดจะหยุดพร้อมบอกเหตุผล

เงื่อนไขนี้ใช้ดักทุก endpoint: ถ้า `content-type` ไม่ใช่ JSON แปลว่าถูกเด้งไปหน้า login
หรือบัญชีไม่มีสิทธิ์ ไม่ใช่ข้อมูลว่าง

---

## 2. Endpoints ที่เราใช้

### 2.1 ทะเบียนยูนิต — `RE/MasterX/ProjectData_ProjectModal`

```
GET RE/MasterX/ProjectData_ProjectModal?show_zero_unit=Y&show_unit=Y&text=&skip=0&take=
```

ต้องมี `show_unit=Y` ไม่อย่างนั้นได้แค่ระดับโครงการ

ผลลัพธ์เป็น **โครงสร้างแบน 3 ระดับปนกันในรายการเดียว** ต้องแยกเองตามกฎนี้

| ระดับ | วิธีดู |
| --- | --- |
| โครงการ | `projrunno === "0"` และ `refcode` ตรงกับ refcode ของโครงการ |
| อาคาร | ช่อง `room` ว่าง หรือ `room` เท่ากับ `area_code` |
| ห้อง | ที่เหลือทั้งหมด |

ฟิลด์ที่ใช้จริง

| ฟิลด์ Mango | ใช้เป็น |
| --- | --- |
| `pre_event2` | รหัสโครงการ (เช่น `2026001`) |
| `pre_des` | ชื่อโครงการ |
| `pre_event` | รหัสยูนิต ใช้เป็นกุญแจจับคู่กับราคาและธุรกรรม |
| `room` | เลขห้อง |
| `area_code` / `area_name` | อาคาร |
| `unit_style_name` | แบบห้อง (ภาษาไทย) |
| `refcode` | รหัสอ้างอิง — **ระดับห้องเป็นรายยูนิต ระดับอาคารเป็นรายอาคาร** |

> **กับดักที่เคยเจอ** ตอนแรกนับจำนวนอาคารโดยใช้ `refcode` เป็นกุญแจ ผลออกมา 1,858 อาคาร
> เพราะที่ระดับห้อง `refcode` ไม่ซ้ำกันเลย แก้เป็นนับด้วย `pre_event2::ชื่ออาคาร` แทน

ชั้นไม่มีในข้อมูล เราคำนวณจากเลขห้องเอง (`101` → ชั้น 1) และใช้เฉพาะส่วนแรกของรหัส
เพื่อไม่ให้ห้องรวมอย่าง `4926 - 4927 - 4928` กลายเป็นเลขชั้น 12 หลัก

### 2.2 ธุรกรรมและราคา — `re/reportx/All_Transaction_Data`

```
GET re/reportx/All_Transaction_Data?pre_event2_arr=<รหัสโครงการ คั่นด้วย , หรือว่าง = ทุกโครงการ>
```

ตอบกลับเป็นอ็อบเจกต์ที่มีหลาย dataset ในก้อนเดียว เราเก็บทุกช่องที่เป็น array

| dataset | เนื้อหา |
| --- | --- |
| `transaction` | ใบจอง/สัญญาแต่ละรายการ พร้อมสถานะและวันที่ |
| `transaction_detail` | รายละเอียดงวดของแต่ละธุรกรรม |
| `pricelist` | ราคาตั้งต่อยูนิต (`asking_price`) |
| `status_loan` | สถานะสินเชื่อ |
| `sale_target` | เป้าการขาย |

การจับคู่
* ราคา: `pricelist.pre_event` ตรงกับ `pre_event` ของห้อง เอาเฉพาะแถวที่ `active` ไม่ใช่ `N`
* สถานะ: เลือกธุรกรรมที่ `book_date` ใหม่สุดของ `pre_event` นั้น ข้ามแถวที่ `active = N`

### 2.3 สถานะ Holding — `Api/Public/LastTransaction`

```
GET Api/Public/LastTransaction?maincode=MG1&pre_event2=<รหัสโครงการ>&pre_event=
```

ชุด `All_Transaction_Data` **ไม่มีสถานะ Holding** ทำให้ห้องที่ Mango ถือ Holding อยู่ออกมาเป็นว่าง
(LOVEIT-D มี 47 ห้องที่เข้าข่ายนี้) หน้าจอ `rex_trn_sale/trn_sale_020100_show_units` ของ Mango
ดึงจาก endpoint นี้แทน เราจึงใช้มันเสริม

ยังไม่ได้ยืนยัน schema จริง โค้ดจึงเดาชื่อคอลัมน์เองจากรายการใน `LAST_TX_UNIT_KEYS` และ
`LAST_TX_STATUS_KEYS` ถ้ารันแล้วบอกว่าเดาไม่ได้ ให้เพิ่มชื่อคอลัมน์จริงลงในสองค่านั้น

---

## 3. การแปลงเป็นข้อมูลของ Booking

### 3.1 ชื่อโครงการ

| Mango | Booking |
| --- | --- |
| olympus city garden | `OLYMPUS` |
| love it wongamat beach pattaya - d | `Project LOVEIT` |
| lumina luxury pool villa | `Project LUMINA` |

### 3.2 ชื่ออาคาร

| Mango | Booking |
| --- | --- |
| BARCELONA | `BARCELON` |
| BLISSLOVE / COSMICA / AUPHORIA | `LUMINA` (วิลล่ารวมเป็นอาคารเดียว) |

### 3.3 แบบห้อง

`1 ห้องนอน` → `1 Bedroom` · `1 สตูดิโอ` → `Studio` · `2 ห้องนอน` → `2 Bedroom` ·
`3 ห้องนอน` → `3 Bedroom` · `Type1 (Auphoria Villa)` → `Auphoria Villa` (และแบบเดียวกันกับ Type2/Type3)

### 3.4 รหัสห้อง

คอนโดใช้เลขห้องตามเดิม วิลล่า Lumina แปลง `PLOT 7` เป็น `L7`

ตอนนำเข้า ถ้าเลขยูนิตซ้ำกันข้ามอาคาร ระบบ Booking จะเติมรหัสอาคารหน้ารหัสห้องให้เอง
(`disambiguateRoomCodes`) เครื่องมือ **Shorten unit codes** ใช้ย่อรหัสยาวให้เหลือตัวนำหน้าที่สั้นที่สุด
ที่ยังไม่ซ้ำ เช่น `APOLLO323` เป็น `A323`

ตอนจับคู่ห้องระหว่างซิงก์ เราเทียบด้วย `comparableCode()` ซึ่งตัดตัวอักษรนำหน้าออกก่อน
รหัส `A101` และ `APOLLO323` ของ Booking จึงจับคู่กับ `101` และ `323` ของ Mango ได้

### 3.5 สถานะ

ลำดับขั้นใน Mango: ว่าง → Holding → จองล่วงหน้า → ใบจอง → สัญญา → ดาวน์ → โอน

**ว่างเท่านั้นคือว่าง ที่เหลือขึ้น "ขายแล้ว" ทั้งหมด** (ผู้ดูแลระบบกำหนด 6 ต.ค. 2026)

| Mango | Booking | หน้าเว็บแสดง |
| --- | --- | --- |
| ยกเลิก (`cancel_status`) | Available | ว่าง |
| โอน (`transfer_status`) | Booked | ขายแล้ว |
| ดาวน์ (`down_status`) | Booked | ขายแล้ว |
| สัญญา (`contract_status`) | Booked | ขายแล้ว |
| ใบจอง (`book_status`) | Booked | ขายแล้ว |
| Holding (`hold_status`) | Booked | ขายแล้ว |
| ว่าง | Available | ว่าง |

ตรวจตามลำดับนี้จากบนลงล่าง ขั้นที่สูงกว่าชนะเสมอ — "ยกเลิก" จึงชนะทุกอย่างและคืนห้องเป็นว่าง

ห้องที่มีคนถืออยู่แล้วต้องไม่ดูเหมือนยังขายได้ จึงไม่แยก "จองแล้ว" / "รอชำระเงิน" อีก
รายละเอียดและผลข้างเคียงอยู่ใน `docs/mango-re.md` หัวข้อ 12

---

## 4. คำสั่งที่ใช้จริง

ใส่รหัสผ่านผ่าน `read` เสมอ อย่าพิมพ์ติดกับคำสั่งเพราะจะติดอยู่ใน shell history

```bash
read -p  'Mango user: ' MANGO_USER
read -sp 'Mango pass: ' MANGO_PASS; echo
export MANGO_USER MANGO_PASS
```

| งาน | คำสั่ง |
| --- | --- |
| ตรวจว่าเชื่อมต่อได้และข้อมูลครบไหม | `node scripts/mango-re-probe.mjs` |
| ดูโครงสร้าง LastTransaction / นับ Holding | `PROJECT=2026001 node scripts/mango-last-transaction.mjs` |
| แปลงเป็นไฟล์นำเข้า Booking | `node scripts/mango-to-booking.mjs` |
| ดูว่าซิงก์จะเปลี่ยนอะไรบ้าง (ไม่เขียน) | `DRY_RUN=1 node scripts/sync-mango-rooms.mjs` |
| ซิงก์จริง | `node scripts/sync-mango-rooms.mjs` |

ตัวแปรที่ปรับได้ของสคริปต์ซิงก์

| env | ค่าเริ่มต้น | ความหมาย |
| --- | --- | --- |
| `MANGO_BASE_URL` | production.re ของไชยธนินทร์ | ปลายทาง Mango |
| `MANGO_MAINCODE` | `MG1` | บริษัทที่ล็อกอิน |
| `BOOKING_API_URL` | `https://booking.chaithanin.com` | ปลายทาง Booking |
| `BOOKING_USER` / `BOOKING_PASSWORD` | — | บัญชี Booking ที่มีสิทธิ์ `room.import_export` |
| `PROJECTS` | ทุกโครงการ | จำกัดโครงการ คั่นด้วย `,` |
| `FIELDS` | `status` | เลือกว่าจะซิงก์อะไร จาก `price,status,layout,size` |
| `PRICE_MODE` | `ratio` | `ratio` คงสัดส่วน FQ/TQ ต่อ TC ไว้ · `tc` เขียนเฉพาะ TC · `all` เขียนทับทั้งสามช่อง |
| `DRY_RUN` | ปิด | ดูอย่างเดียว ไม่เขียน |
| `MAX_CONFLICTS` | `50` | ถ้าจะเปลี่ยนห้องที่มีลูกค้าแล้วเกินจำนวนนี้ ให้หยุด |

---

## 5. กติกาการซิงก์

ตัดสินใจไว้แล้วและฝังอยู่ในโค้ด

* ค่าเริ่มต้นซิงก์ **เฉพาะสถานะ** (เปิดราคา / พื้นที่ / ประเภท-ชั้น-อาคาร เพิ่มได้ด้วย `FIELDS`)
* **Mango ชนะเสมอ** เมื่อข้อมูลขัดกัน
* ห้องที่มีใน Mango แต่ไม่มีใน Booking **รายงานอย่างเดียว ไม่สร้างให้**
* รันวันละครั้งตอนเช้า
* ไม่แตะ ชื่อลูกค้า เบอร์โทร เซลส์ เอเจนซี่ โควตา ขนาด ราคา วิว ทิศ และรูปภาพ
  (ขนาดกับราคาเลิกซิงก์แล้ว เพราะพื้นที่สองชุดของ Mango ไม่ตรงกัน — ดู `docs/mango-re.md` หัวข้อ 12)
* ราคาปัดเป็นจำนวนเต็มบาท
* `PRICE_MODE=ratio` เป็นค่าเริ่มต้นเพราะบางโครงการตั้งราคาโควตาต่างชาติสูงกว่าราคาไทย
  (LOVEIT ตั้ง FQ สูงกว่า TC อยู่ 8% ทั้ง 731 ห้อง) ถ้าเขียนราคาเดียวลงทั้งสามช่องจะลบส่วนต่างนี้ทิ้ง

---

## 6. ข้อควรระวัง

* **ห้ามฝังรหัสผ่านในโค้ดหรือใน git** ส่งผ่าน environment variable หรือ Secret Manager เท่านั้น
* **cookie ของ session คือกุญแจเต็มใบ** ถ้าคัดลอกคำสั่ง curl จาก DevTools มาแชร์ ให้ถือว่า session นั้น
  รั่วแล้ว ต้อง logout เพื่อฆ่ามันทิ้ง
* **ยังไม่ควรเปิดซิงก์จริงกับ LOVEIT** จนกว่าจะยืนยันคอลัมน์ของ LastTransaction เสร็จ
  ไม่อย่างนั้นห้อง Holding 47 ห้องจะถูกเปลี่ยนเป็น Available (คลี่คลายแล้ว — อ่านสถานะจาก mapdata)
* **รัน dry run ก่อนเสมอ** แล้วดูจำนวนห้องที่จะเปลี่ยนราคา ถ้าราคาใน Booking เป็นราคาโปรโมชัน
  ให้ใช้ `FIELDS=status` (ค่าเริ่มต้น) เพื่อไม่ให้ราคาถูกทับ
* ถ้าได้ HTML แทน JSON แปลว่า session หลุดหรือบัญชีไม่มีสิทธิ์ ไม่ใช่ข้อมูลว่าง
* การเชื่อมต่อนี้ไม่แตะระบบ Agency Care ใดๆ ทั้งสิ้น
