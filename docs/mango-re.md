# Mango RE → Booking: ตรวจสอบข้อมูลที่จำเป็น (read-only)

Mango RE (`chaithanin.mangoanywhere.com/production.re`) เป็น ASP.NET MVC ที่หน้าจอทุกหน้าดึงข้อมูลผ่าน JSON endpoint ของตัวเอง
(รายละเอียดใน `Mango_RE_API_findings.md` ของทีม) สคริปต์ `scripts/mango-re-probe.mjs` ใช้ endpoint เหล่านั้น **แบบอ่านอย่างเดียว (GET เท่านั้น)**
เพื่อตอบคำถามเดียว: *ข้อมูลที่ระบบ Booking ต้องใช้ในการนำเข้าห้อง หาได้ครบจาก Mango ไหม และอยู่ที่ dataset/field ไหน*

## 1. วิธีรัน

```bash
# ใช้ service account ที่มีสิทธิ์อ่านทุกโครงการ — ห้ามฝัง user/password ในโค้ด
export MANGO_USER='<username>'
export MANGO_PASS='<password>'
npm run mango:probe            # = node scripts/mango-re-probe.mjs
```

ตัวเลือก (env): `MANGO_BASE_URL` (ค่าเริ่มต้น production.re), `MANGO_MAINCODE` (บริษัทที่ login: MG1 ไชยธนินทร์ (ค่าเริ่มต้น), MG2 เดอะ ซัน ไลท์ เรสซิเด้นซ์ 9, MG3 มาริน่า โกลเด้น เบย์ วิคทอเรีย, MG4 โกลบอล ท็อป กรุ๊ป, MG5 มาริน่า โกลเด้น เบย์ เอลย่า, MG6 มาริน่า โกลเด้น เบย์ เจนีวา), `MANGO_PROJECTS=P01,P02` (จำกัดโครงการ), `OUT=` ไฟล์รายงาน, `SAMPLES=` จำนวนแถวตัวอย่าง (0 = ไม่เก็บ), `TIMEOUT_MS`

รันได้จากเครื่องที่เข้าถึง Mango ได้ (Cloud Shell ก็ได้ — มี Node 22) ไม่ต้องติดตั้งอะไรเพิ่ม (ใช้ `fetch` ในตัวของ Node)

## 2. สิ่งที่สคริปต์ทำ

| ขั้น | endpoint | ใช้ทำอะไร |
|---|---|---|
| login | `GET /Authentication/Login` → `POST /authentication/login_do` `{userid, userpass, maincode}` แล้วเช็ค `GET /api/public/AuthStatus` | หน้า login เป็น Vue (ปุ่ม `doLogin()` ยิง axios) ไม่ใช่ฟอร์ม ASP.NET; สคริปต์อ่านรายชื่อบริษัท (`compData`) จากหน้า, ส่ง JSON ก่อน ถ้าไม่รับค่อยส่ง form-urlencoded, เก็บ session cookie เอง; ถ้ารหัสผ่านหมดอายุ (`error_type=ChangePassword`) จะบอกให้ไปเปลี่ยนในหน้าเว็บก่อน |
| projects | `RE_Master_data/projectmodal3` | รหัสโครงการ `pre_event2` + ชื่อ |
| unit status count | `rex_master_center_data/mas_center_unit_status_count` | จำนวนยูนิตแยกสถานะ |
| units | `RE/MasterX/ProjectData_ProjectModal?show_unit=Y` | **unit master** — ที่เดียวที่น่าจะมี ตึก/ชั้น/ประเภท/ขนาด (รูปแบบผลลัพธ์ยังไม่เคยเปิดดู สคริปต์รองรับทั้ง array และ object ซ้อน) |
| All_Transaction_Data | `re/reportx/All_Transaction_Data` | transaction / transaction_detail / status_loan / pricelist / sale_target |
| report catalog | `rex_rpt/MenuReportReadList` | เผื่อหา endpoint รายงานเพิ่ม |

จากนั้นเทียบทุกคอลัมน์นำเข้าห้องของ Booking (`server/lib/rooms.ts` → `normalizeImportRow`) กับฟิลด์ที่พบ:
ชื่อที่รู้แน่จากเอกสาร (เช่น `pricelist.asking_price`) และชื่อที่ *เดาจาก pattern* (เช่น `building|tower`, `floor`, `area|sqm`) ซึ่งจะมีเครื่องหมาย `?` ต้องเปิดดูค่าจริงยืนยัน

ผลลัพธ์: ตารางบนจอ + `mango-probe-report.json` (ชื่อลูกค้า/เบอร์โทร/อีเมล/เลขบัตรในตัวอย่างถูกปิดบังแล้ว, ไม่บันทึกรหัสผ่าน)
exit code: `0` ครบ, `1` ฟิลด์จำเป็นหาไม่เจอ, `2` login/endpoint ล้มเหลว

## 3. ฟิลด์ที่ Booking ต้องใช้ ↔ แหล่งใน Mango (ตามเอกสาร ยังไม่ได้ยืนยันกับระบบจริง)

| Booking | จำเป็น | แหล่งที่รู้แล้ว | ต้องยืนยันจาก unit master |
|---|---|---|---|
| Project | ✔ | `projects.name` / `pre_event2` | – |
| Room | ✔ | `pricelist.pre_event`, `transaction.pre_event` | รูปแบบรหัส (A101 / 0101 / A-101) ต้องตรงกับ Booking |
| Building, Floor | ✔ | – | ต้องมีใน unit master (หรือแยกจากรหัสห้อง) |
| Price (TC/FQ/TQ) | ✔ | `pricelist.asking_price2` (TC, TQ) · `pricelist.asking_price` (FQ) | ยืนยันความหมายคอลัมน์ 17 พ.ย. 2026 — ดูหัวข้อ "ราคาโควตา TC / FQ / TQ" |
| Status | ✔ | `transaction.book/contract/transfer/cancel_status` | ยูนิตที่ไม่มี transaction = Available; การแปลง: cancel→Available ที่เหลือ (transfer / down / contract / book / hold) →Booked |
| Type, Size, View, Direction | – | – | คาดว่าอยู่ใน unit master |
| Quota (TC/FQ/TQ) | – | – | อาจไม่มีใน Mango (สัญชาติลูกค้า?) |
| Customer, Sale, BookingID, BookingTime | – | `transaction.customer_name`, `salename`, `book_number`/`docno`, `book_date` | – |
| Mobile, Agency, Note, Image | – | – | ต้องหา endpoint ลูกค้า/เอเจนต์เพิ่ม หรือไม่ซิงก์ |

## 4. ขั้นต่อไป (หลังรัน probe กับระบบจริง)

1. ส่ง `mango-probe-report.json` มาให้ดู → ยืนยันชื่อฟิลด์ที่มี `?` และรูปแบบรหัสห้อง
2. ตัดสินใจทิศทาง: Mango เป็นต้นทาง "ราคา/สถานะ/ลูกค้า" แล้ว Booking นำเข้าตามรอบ (เหมือน `agency-care-sync` เป็น Cloud Run Job) หรือแค่นำเข้าครั้งเดียวผ่านไฟล์ Excel
3. ขอเอกสาร Official API (หน้า `rex_settings/api_tokens`) จาก Mango ควบคู่กัน — ถ้าได้ เปลี่ยนเฉพาะขั้น login

## 5. ข้อควรระวัง

- อ่านอย่างเดียว: สคริปต์ไม่เรียก endpoint save/update ใดๆ
- ใช้ service account แยก (ระบบมี audit log ทุกการเปิดเมนู) และแจ้ง Mango ให้ทราบว่าจะเชื่อมต่อ
- endpoint ภายในไม่มีสัญญาว่าจะไม่เปลี่ยน — ตาราง coverage ในรายงานใช้เป็น schema check ได้ทุกครั้งที่รัน

## 6. ผลการทดสอบกับระบบจริง (11 ก.ย. 2026, บริษัท MG1)

login ผ่าน `authentication/login_do` สำเร็จ ดึงข้อมูลได้ครบ:

| โครงการใน Mango | ห้อง | อาคาร |
|---|---|---|
| Olympus City Garden (OLP) | 1,038 | APOLLO 190 · BARCELONA 132 · CORSICA 195 · DELOS 195 · EDEN 131 · FLORENCE 195 |
| Love It Wongamat Beach Pattaya - D (LIWB-D) | 751 | A 191 · B 200 · C 176 · D 184 |
| Lumina Luxury Pool Villa (LMN) | 69 | BlissLove 20 · Cosmica 6 · Auphoria 43 |

* **Building** ← `area_code` / `area_name` ของแถวห้อง (100%)
* **Floor** ← เลขห้อง (96%; ที่เหลือคือวิลล่า Lumina ที่ไม่มีชั้น)
* **รหัสห้อง** เป็นเลขล้วน (`101`) 1,764 ห้อง, ห้องรวม (`215-216`) 25 ห้อง, วิลล่า (`PLOT 7`) 69 ห้อง
* **ราคา** 1,830/1,858 ห้อง · **ธุรกรรม** 978 ห้อง · สถานะที่แปลงแล้ว: Available 880 · Booked 776 · Waiting Payment 171 · Reserved 31
* **ไม่มีใน Mango**: ขนาดห้อง (SQM), วิว, ทิศ, โควตา TC/FQ/TQ, เอเจนซี่, เบอร์โทร, รูปห้อง

ทดสอบแปลงเป็นรูปแบบนำเข้าของ Booking แล้วส่งเข้า `import-preview`: **ตรงกับห้องที่มีอยู่ 1,570 จาก 1,858 แถว (85%)**
(OLYMPUS 804, LOVEIT 729, LUMINA 37) ที่เหลือเป็นห้องที่ Mango มีแต่ Booking ยังไม่มี

## 7. แปลงเป็นไฟล์นำเข้า Booking

```bash
npm run mango:probe                                            # ได้ mango-probe-report-units-preview.csv
node scripts/mango-to-booking.mjs mango-probe-report-units-preview.csv
```

ตัวเลือก (env): `PROJECTS="OLYMPUS,Project LOVEIT"` จำกัดโครงการ · `WITH_CUSTOMER=1` ใส่คอลัมน์ลูกค้า/เซลส์/เลขจอง · `OUT=` ชื่อไฟล์ผลลัพธ์

ตารางแปลงที่ใช้ (แก้ได้ใน `scripts/lib/mangoProbe.mjs`):

| Mango | Booking |
|---|---|
| Olympus City Garden | OLYMPUS |
| Love It Wongamat Beach Pattaya - D | Project LOVEIT |
| Lumina Luxury Pool Villa | Project LUMINA |
| อาคาร BARCELONA | BARCELON |
| อาคาร BlissLove / Cosmica / Auphoria | LUMINA |
| ห้อง `PLOT 7` | `L7` |
| 1 ห้องนอน / 1 สตูดิโอ / 2 ห้องนอน | 1 Bedroom / Studio / 2 Bedroom |

ไฟล์ผลลัพธ์มีเฉพาะคอลัมน์ที่ Mango มีจริง (Project, Building, Floor, Room, Type, Price, Status)
คอลัมน์อื่นของ Booking (ขนาด วิว ทิศ โควตา เอเจนซี่ รูป) จะไม่ถูกทับ

**แนะนำ**: รอบแรกนำเข้าด้วยโหมด **Update existing only** แล้วตรวจหน้า preview ก่อน เพื่อไม่ให้สร้างห้องใหม่โดยไม่ตั้งใจ

## 8. ซิงก์อัตโนมัติ Mango → Booking

`scripts/sync-mango-rooms.mjs` (`npm run mango:sync`) ดึงข้อมูลจาก Mango แล้วอัปเดตห้องใน Booking ตามกติกาที่ตกลงไว้:

* **Mango เป็นต้นทางความจริง** — เมื่อข้อมูลขัดกัน ใช้ค่าจาก Mango
* อัปเดตเฉพาะ **ราคา / สถานะ / ประเภทห้อง-ชั้น** เท่านั้น
  ไม่แตะ ข้อมูลลูกค้า เบอร์โทร เซลส์ เอเจนซี่ โควตา ขนาด วิว ทิศ รูป และหมายเหตุ
* **ไม่สร้างห้องใหม่** (ใช้ import โหมด `update`) ห้องที่ Mango มีแต่ Booking ไม่มี → รายงานอย่างเดียว
* ห้องที่ Booking กำลังจองอยู่ (Pending / Waiting Payment / Reserved / Booked) แล้ว Mango บอกต่าง
  **จะถูกทับตาม Mango** และถูกบันทึกไว้ในส่วน "overwrite active bookings" ของทุกรอบ

### ตัวแปรแวดล้อม

| ตัวแปร | ความหมาย |
|---|---|
| `MANGO_USER` / `MANGO_PASS` | บัญชี Mango (ควรเป็น service account อ่านอย่างเดียว) |
| `MANGO_BASE_URL` / `MANGO_MAINCODE` | ค่าเริ่มต้น production.re / `MG1` |
| `BOOKING_API_URL` | ค่าเริ่มต้น `https://booking.chaithanin.com` |
| `BOOKING_USER` / `BOOKING_PASSWORD` | บัญชี Booking ที่มีสิทธิ์ `room.import_export` |
| (ไม่ใส่บัญชี) | รันจากหน้าจอโดยไม่ export บัญชี สคริปต์จะ**ถาม username / password ตอนรัน** (Mango ก่อน แล้ว Booking ถ้าไม่มี `BOOKING_TOKEN`) รหัสผ่านไม่แสดงขณะพิมพ์และไม่ค้างในประวัติคำสั่ง — ใช้ได้กับ `sync-mango-rooms`, `merge-mango-rooms`, `compare-sizes-mango` · งานอัตโนมัติ (Cloud Run Job) ไม่มีคนพิมพ์ จึงยังต้องใส่ตัวแปรเหมือนเดิม |
| `DRY_RUN=1` | ดูผลอย่างเดียว ไม่เขียน — **ใช้กับรอบแรกเสมอ** |
| `PROJECTS` | จำกัดโครงการ เช่น `"OLYMPUS,Project LOVEIT"` |
| `FIELDS` | เลือกสิ่งที่ซิงก์ จาก `price,status,layout,size` (**ค่าเริ่มต้น: `status` เท่านั้น** — ดูหัวข้อ 12) |
| `MAP_STATUS` | `0` = ไม่ต้องอ่านสถานะจาก `mapeditor/mapdata` (ไม่แนะนำ — `All_Transaction_Data` ไม่มี Holding ห้องกลุ่มนั้นจะกลายเป็น Available) |
| `PRICE_MODE` | เลือกว่าคอลัมน์ราคาไหนของ Mango ลงโควตาไหน — ดูหัวข้อถัดไป (ค่าเริ่มต้น `quota`) |
| `PRICE_SCOPE` | `available` (ค่าเริ่มต้น) แก้ราคาเฉพาะห้องว่าง · `all` ทุกห้อง — ดูหัวข้อถัดไป |
| `PRICE_SHEET` | ไฟล์ใบราคา .xlsx จากหน้า Project Unit Price — แหล่งเดียวของ `asking_price2` (ราคาไทย) |
| `REPORT` | เขียนรายงานละเอียดเป็นไฟล์ JSON |
| `MAX_CONFLICTS` | ถ้าจะทับการจองที่ยังใช้งานอยู่เกินจำนวนนี้ ให้หยุดไว้ก่อน (ค่าเริ่มต้น 50, `0` = ไม่จำกัด) |

### ราคาโควตา TC / FQ / TQ

ใบราคาของ Mango (หน้า Project Unit Price / ชุดข้อมูล `pricelist`) มีราคาสามคอลัมน์
ผู้ดูแลระบบยืนยันความหมายเมื่อ 17 พ.ย. 2026 จากไฟล์ราคา LOVEIT:

| คอลัมน์ Mango | ลงช่องไหนใน Booking | หมายเหตุ |
|---|---|---|
| `asking_price2` | **TC และ TQ** (และราคาหลัก) | ราคาโควตาไทย |
| `asking_price` | **FQ** | ราคาโควตาต่างชาติ — LOVEIT ส่วนใหญ่สูงกว่า `asking_price2` 12–23% (มัธยฐาน 17%) ไม่ใช่ 8% คงที่ |
| `bottom_price` | ไม่ใช้ | = `asking_price` × 0.95 ราคาต่ำสุดที่ขายได้ ไม่ใช่ราคาตั้งขาย |

ก่อนหน้านั้นตัวซิงก์เข้าใจว่า Mango มีราคาเดียว (`asking_price`) แล้วเอาไปลง TC ซึ่งผิดช่อง —
เทียบราคา LOVEIT ด้วยกติกาเดิมจึงขึ้นว่าต่าง 717 จาก 751 ห้อง ทั้งที่ TC ใน Booking ตรงกับ `asking_price2` อยู่แล้ว

| โหมด | ผลลัพธ์ |
|---|---|
| `quota` (**ค่าเริ่มต้น**) | `asking_price2` → TC, TQ และราคาหลัก · `asking_price` → FQ ห้องที่ Mango ไม่มี `asking_price2` จะ**ไม่แตะ TC/TQ** (ไม่เอาราคาต่างชาติไปลงช่องไทย) และถูกรายงานในหัวข้อ `missingThaiPrice` |
| `ratio` | (กติกาเดิม เอา `asking_price` ลง TC) คงสัดส่วนโควตาเดิม — TC ใหม่จาก Mango, FQ ใหม่ = TC ใหม่ × (FQ เดิม ÷ TC เดิม) ห้องที่ทุกโควตาเท่ากันอยู่แล้วก็ยังเท่ากัน |
| `tc` | เขียนเฉพาะราคาหลักและ TC ไม่แตะ FQ/TQ เลย (ระวัง: FQ อาจกลายเป็นต่ำกว่า TC) ห้องที่สัดส่วนเพี้ยนจะถูกรายงานในหัวข้อ `quotaPriceDrift` |
| `all` | เขียนราคาเดียวกันลงทุกโควตา — **ส่วนต่างโควตาต่างชาติจะหายไป** |

ราคาจาก Mango ถูกปัดเป็นจำนวนเต็มบาทก่อนบันทึกเสมอ

#### คอลัมน์ราคาไทยต่างกันตามโครงการ (`THAI_PRICE_COLUMN`)

ราคาโควตาต่างชาติ (FQ) คือ `asking_price` ทุกโครงการ แต่คอลัมน์ที่เป็นราคาโควตาไทย (TC/TQ) ไม่เหมือนกัน — ผู้ดูแลระบบยืนยันเป็นรายโครงการ:

| โครงการ | บริษัท Mango | ราคาไทย (TC/TQ) | ตั้งค่า | ยืนยันเมื่อ |
|---|---|---|---|---|
| Project LOVEIT | MG1 | `asking_price2` | (ค่าเริ่มต้น) | 17 พ.ย. 2026 |
| MARINA GOLDEN BAY VICTORIA | MG3 | `bottom_price` | `THAI_PRICE_COLUMN=bottom_price` | 1 ธ.ค. 2026 |

ใบราคา Marina ไม่มี `asking_price2` เลย (0 จาก 683 ห้อง) ถ้าลืมใส่ `THAI_PRICE_COLUMN=bottom_price` ตัวซิงก์จะไม่แตะ TC/TQ สักห้อง (ขึ้น `missingThaiPrice` ทั้งโครงการ)
ส่วน LOVEIT `bottom_price` = `asking_price` × 0.95 ซึ่งไม่ใช่ราคาไทย — **อย่าใช้ค่าของโครงการหนึ่งกับอีกโครงการ**

```bash
MANGO_MAINCODE=MG3 DRY_RUN=1 FIELDS=price PROJECTS="MARINA GOLDEN BAY VICTORIA" \
  PRICE_SHEET=~/marina-price.xlsx THAI_PRICE_COLUMN=bottom_price node scripts/sync-mango-rooms.mjs
```

ค่าที่ไม่รองรับ หรือใส่ `THAI_PRICE_COLUMN` โดยไม่มี `PRICE_SHEET` สคริปต์จะหยุดทันที ไม่ถอยไปใช้ค่าเริ่มต้นเงียบๆ

#### ราคาเขียนเฉพาะห้องว่าง (`PRICE_SCOPE`)

ค่าเริ่มต้น `PRICE_SCOPE=available`: ตัวซิงก์แก้ราคา**เฉพาะห้องที่สถานะ Available** ห้องที่ขาย จอง กันไว้ หรือรอชำระเงิน
คงราคาเดิม และถูกเก็บในรายงานหัวข้อ `priceSkippedNotAvailable` (พร้อมส่วนต่างราคา) — ผู้ดูแลระบบสั่งไว้ 17 พ.ย. 2026

- ที่มา: เทียบราคา LOVEIT พบ TC ต่างจาก Mango 188 ห้อง ในนั้น 187 ห้องขายหรือจองไปแล้ว (Booked 133 · Reserved 54)
  ราคาบนเว็บของกลุ่มนี้สูงกว่า `asking_price2` 10–15% และตัวเลขฝั่ง Mango บางห้องยังผิด (A819-820) ห้องว่างที่ต่างมีห้องเดียว (C709)
- "ว่าง" ดูจากสถานะ**หลัง**ซิงก์รอบนั้น: ซิงก์ `FIELDS=status,price` ห้องที่ Mango ปล่อยกลับมาว่างได้ราคาใหม่ในรอบเดียวกัน
  ห้องที่เพิ่งถูกขายไม่ได้ · ซิงก์ราคาอย่างเดียวใช้สถานะฝั่ง Booking
- คำเตือนราคา (`missingThaiPrice`, `foreignBelowThai`) ขึ้นเฉพาะห้องที่จะถูกเขียน
- `PRICE_SCOPE=all` = เขียนทุกห้องแบบเดิม · ตัวรวมห้อง (`merge-mango-rooms`) ไม่ได้ใช้กติกานี้

#### `asking_price2` ไม่มีในข้อมูลที่ดึงสด — ต้องใช้ใบราคา (`PRICE_SHEET`)

ตรวจกับ MG1 เมื่อ 17 พ.ย. 2026: ชุด `pricelist` ของ `re/reportx/All_Transaction_Data` มีแค่
`pre_event, pre_event2, asking_price, revise, active` (1,838 แถว) **ไม่มี `asking_price2` และ `bottom_price`**
ราคาโควตาไทยจึงมีอยู่ที่เดียวคือไฟล์ .xlsx ที่ export จากหน้า Project Unit Price ของ Mango

```bash
DRY_RUN=1 FIELDS=price PROJECTS="Project LOVEIT" PRICE_SHEET=~/loveit-price.xlsx node scripts/sync-mango-rooms.mjs
```

- ไฟล์ถูกอ่านในเครื่อง (ตัวอ่าน .xlsx ใน `scripts/lib/xlsx.mjs` ไม่ต้อง `npm install`) จับคู่กับข้อมูลสดด้วย `pre_event2` + `pre_event`
- เอาจากไฟล์เฉพาะ `asking_price2` — `asking_price` ยังใช้ของสด ถ้าสองค่าไม่ตรงกันแปลว่าไฟล์เก่ากว่า Mango
  ตัวซิงก์จะเตือนพร้อมรายชื่อห้อง ให้ export ใหม่ก่อนรันจริง
- ไม่ใส่ `PRICE_SHEET` = เทียบได้เฉพาะ FQ และ TC/TQ ไม่ถูกแตะ (ทุกห้องขึ้นใน `missingThaiPrice`)
- ไฟล์ใบราคาเป็นของโครงการเดียว ใช้คู่กับ `PROJECTS` ของโครงการนั้นเสมอ

ตัวซิงก์พิมพ์บรรทัด `ราคาจาก Mango: asking_price (FQ) N ห้อง · asking_price2 (TC/TQ) N ห้อง` ทุกครั้งที่ซิงก์ราคา
ถ้า `asking_price2` ขึ้น 0 ห้อง แปลว่าชุดข้อมูล `pricelist` ของบริษัทนั้นไม่ส่งคอลัมน์นี้มา — **อย่าเพิ่งรันจริง**
(ความหมายคอลัมน์ยืนยันจาก LOVEIT/MG1 เท่านั้น โครงการของบริษัทอื่นให้ dry-run แล้วเทียบกับใบราคาก่อน)

ห้องที่ `asking_price` ต่ำกว่า `asking_price2` (ราคาต่างชาติถูกกว่าราคาไทย) ถูกรายงานในหัวข้อ `foreignBelowThai`
ตัวซิงก์ยังทำตามกติกา ไม่แก้ตัวเลขให้เอง — ใบราคา LOVEIT วันที่ 17 พ.ย. 2026 มี 18 ห้องแบบนี้ (A118–A120, A318–A320 … A818)
และมี 8 ห้องที่ส่วนต่างเกิน 30% (A819-820 ราคาไทยยังเป็นราคาห้องเดี่ยว, B102–B802) ซึ่งต้องให้ฝ่ายขายยืนยันในฝั่ง Mango

### ลองก่อนใช้จริง

```bash
export MANGO_USER=... MANGO_PASS=... BOOKING_USER=... BOOKING_PASSWORD=...
DRY_RUN=1 REPORT=sync-report.json npm run mango:sync
```

ดูตัวอย่างราคาที่จะเปลี่ยนก่อนรันจริง:

```bash
node -e 'const r=require("./sync-report.json");console.log(r.updates.filter(u=>u.changed.price).slice(0,10).map(u=>`${u.project}/${u.building}/${u.room}: ${u.changed.price.from} → ${u.changed.price.to}`).join("\n"))'
```

อ่านบรรทัดสรุปและ `sync-report.json` ให้ครบก่อน โดยเฉพาะ `conflicts` (ห้องที่จะถูกทับ) และ
`staleCustomer` (ห้องที่จะกลายเป็นว่าง แต่ยังมีชื่อลูกค้าค้างใน Booking — ต้องไปลบเองที่ Room Management)

### ตั้งเป็น Cloud Run Job รายวัน (โปรเจกต์ ctn-booking)

รันใน Cloud Shell ทีละบล็อก

```bash
PROJECT_ID=ctn-booking
REGION=asia-southeast1
IMAGE=$REGION-docker.pkg.dev/$PROJECT_ID/booking/booking:latest
gcloud config set project $PROJECT_ID
```

เก็บรหัสผ่านใน Secret Manager (พิมพ์ค่าเมื่อระบบถาม — อย่าพิมพ์ต่อท้ายคำสั่ง)

```bash
read -p  "Mango user: "     MANGO_USER
read -sp "Mango password: " MANGO_PASS; echo
read -p  "Booking user: "     BOOKING_USER
read -sp "Booking password: " BOOKING_PASSWORD; echo

printf %s "$MANGO_USER"       | gcloud secrets create mango-sync-user     --data-file=- 2>/dev/null || printf %s "$MANGO_USER"       | gcloud secrets versions add mango-sync-user     --data-file=-
printf %s "$MANGO_PASS"       | gcloud secrets create mango-sync-password --data-file=- 2>/dev/null || printf %s "$MANGO_PASS"       | gcloud secrets versions add mango-sync-password --data-file=-
printf %s "$BOOKING_USER"     | gcloud secrets create booking-sync-user     --data-file=- 2>/dev/null || printf %s "$BOOKING_USER"     | gcloud secrets versions add booking-sync-user     --data-file=-
printf %s "$BOOKING_PASSWORD" | gcloud secrets create booking-sync-password --data-file=- 2>/dev/null || printf %s "$BOOKING_PASSWORD" | gcloud secrets versions add booking-sync-password --data-file=-
unset MANGO_USER MANGO_PASS BOOKING_USER BOOKING_PASSWORD
```

ให้สิทธิ์ service account อ่าน secret — **ข้ามขั้นนี้ไม่ได้** ไม่งั้น Job จะ deploy ไม่ผ่านด้วย
`Permission denied on secret ... must be granted the 'Secret Manager Secret Accessor' role`

```bash
SA=booking-run@$PROJECT_ID.iam.gserviceaccount.com

for S in mango-sync-user mango-sync-password booking-sync-user booking-sync-password; do
  gcloud secrets add-iam-policy-binding $S \
    --project=$PROJECT_ID \
    --member="serviceAccount:$SA" \
    --role="roles/secretmanager.secretAccessor"
done
```

การสร้าง secret ไม่ได้ให้สิทธิ์อ่านกับใครโดยอัตโนมัติ แม้แต่ service account ที่จะใช้มันเอง

สร้าง Job (รอบแรกตั้ง `DRY_RUN=1` ไว้ก่อน)

```bash
SA=booking-run@$PROJECT_ID.iam.gserviceaccount.com
gcloud run jobs create mango-room-sync \
  --image=$IMAGE --region=$REGION --service-account=$SA \
  --command=node --args=scripts/sync-mango-rooms.mjs \
  --set-env-vars=BOOKING_API_URL=https://booking.chaithanin.com,DRY_RUN=1,MAX_CONFLICTS=50 \
  --set-secrets=MANGO_USER=mango-sync-user:latest,MANGO_PASS=mango-sync-password:latest,BOOKING_USER=booking-sync-user:latest,BOOKING_PASSWORD=booking-sync-password:latest \
  --max-retries=1 --task-timeout=15m

gcloud run jobs execute mango-room-sync --region=$REGION --wait
gcloud logging read 'resource.type=cloud_run_job AND resource.labels.job_name=mango-room-sync' --limit=40 --format='value(textPayload)'
```

เมื่อผล DRY_RUN ถูกต้องแล้ว ปิด dry-run

```bash
gcloud run jobs update mango-room-sync --region=$REGION --update-env-vars=DRY_RUN=0
```

**ล้างของค้างก่อนรอบแรก** ตอนนี้มี 99 ห้องที่ Booking บอกว่าขายแล้วแต่ Mango บอกยังไม่ถึงขั้นนั้น
ซึ่งเกินเพดาน `MAX_CONFLICTS=50` ถ้าไม่ล้างก่อน Job จะหยุดทุกรอบโดยไม่เขียนอะไรเลย
รันมือครั้งเดียวเพื่อให้สองระบบตรงกัน

```bash
MAX_CONFLICTS=0 npm run mango:sync
```

หลังรอบนี้สองระบบจะตรงกันแล้ว รอบถัดๆ ไปจึงมี conflict น้อยมาก เพดาน 50 กลับมาทำหน้าที่
เป็นเบรกกันข้อมูลเพี้ยนยกชุดได้ตามปกติ

### ตั้งเวลา 4 รอบต่อวัน — 09:00 / 11:00 / 13:00 / 15:00 (เวลาไทย)

```bash
gcloud scheduler jobs create http mango-room-sync-schedule \
  --location=$REGION --schedule="0 9,11,13,15 * * *" --time-zone="Asia/Bangkok" \
  --uri="https://$REGION-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/$PROJECT_ID/jobs/mango-room-sync:run" \
  --http-method=POST --oauth-service-account-email=$SA
```

ถ้าเคยสร้างตัวรายวันไว้แล้ว ให้แก้เวลาแทนการสร้างใหม่ (อย่าให้มีสองตัวยิง Job เดียวกัน)

```bash
gcloud scheduler jobs update http mango-room-sync-daily \
  --location=$REGION --schedule="0 9,11,13,15 * * *" --time-zone="Asia/Bangkok"
```

ตรวจว่าตั้งถูกและดูรอบถัดไป

```bash
gcloud scheduler jobs list --location=$REGION
gcloud scheduler jobs describe mango-room-sync-schedule --location=$REGION \
  --format='value(schedule, timeZone, scheduleTime, state)'
```

สั่งให้รันทันทีเพื่อทดสอบ โดยไม่ต้องรอถึงเวลา

```bash
gcloud scheduler jobs run mango-room-sync-schedule --location=$REGION
gcloud logging read 'resource.type=cloud_run_job AND resource.labels.job_name=mango-room-sync' \
  --limit=40 --format='value(textPayload)'
```

หยุดชั่วคราวและเปิดใหม่

```bash
gcloud scheduler jobs pause  mango-room-sync-schedule --location=$REGION
gcloud scheduler jobs resume mango-room-sync-schedule --location=$REGION
```

**หลัง deploy Booking ทุกครั้ง Cloud Build ชี้ Job ไป image ใหม่ให้เอง**
ขั้น `sync-jobs` ใน `cloudbuild.yaml` ทำงานหลังผ่าน health check แล้วเท่านั้น
อัปเดตเฉพาะ image ส่วน env, secret, ตารางเวลา และ service account ของ Job คงเดิม

รายชื่อ Job อยู่ใน substitution `_SYNC_JOBS` (ค่าเริ่มต้น `mango-room-sync agency-care-sync`)
Job ที่ยังไม่ถูกสร้างจะถูกข้าม ไม่ทำให้ build ล้ม

สั่งเองได้เมื่อต้องการ เช่นตอนย้อน image กลับ

```bash
gcloud run jobs update mango-room-sync --region=$REGION --image=$IMAGE
```

### ปัญหาที่เจอบ่อย

| อาการ | สาเหตุ | แก้ |
| --- | --- | --- |
| `Job [mango-room-sync] could not be found` | อยู่ผิดโปรเจกต์ | `gcloud config get-value project` ต้องเป็น `ctn-booking` ไม่ใช่ `gtg-crm-499607` ซึ่งเป็นของ Agency Care |
| `Permission denied on secret` | service account ยังไม่มีสิทธิ์อ่าน secret | รันบล็อก `add-iam-policy-binding` ข้างบน |
| Job ขึ้น ✗ ใน `gcloud run jobs list` | revision ล่าสุด deploy ไม่สำเร็จ | แก้สาเหตุแล้วสั่ง `update` ซ้ำ ไม่ต้องลบ Job ทิ้ง |
| `sed: can't read docs/mango-re.md` | ไม่ได้อยู่ในโฟลเดอร์โปรเจกต์ | `cd ~/booking` ก่อน |

**ตรวจโปรเจกต์ทุกครั้งก่อนสั่งอะไรที่เขียนข้อมูล** โปรเจกต์ `gtg-crm-499607` คือระบบ Agency Care
ซึ่งตกลงกันว่าจะไม่ไปแตะอะไรทั้งสิ้น

## 9. สถานะ Holding — Api/Public/LastTransaction

ชุด `re/reportx/All_Transaction_Data` **ไม่มี** สถานะ Holding ทำให้ห้องที่ Mango ถือ Holding อยู่ออกมาเป็น
`Available` ในการซิงก์ (LOVEIT-D มี 47 ห้องที่เข้าข่ายนี้) หน้าจอ `rex_trn_sale/trn_sale_020100_show_units`
ของ Mango ดึงจาก endpoint นี้แทน:

```
GET Api/Public/LastTransaction?maincode=MG1&pre_event2=<รหัสโครงการ>&pre_event=
```

ดูโครงสร้างจริงด้วยคำสั่งเดียว (อ่านอย่างเดียว ไม่เขียนอะไรกลับไป Mango):

```bash
read -p  'Mango user: ' MANGO_USER
read -sp 'Mango pass: ' MANGO_PASS; echo
export MANGO_USER MANGO_PASS

node scripts/mango-last-transaction.mjs              # ดูรหัสโครงการทั้งหมดก่อน
PROJECT=all node scripts/mango-last-transaction.mjs  # ไล่ดูทุกโครงการ
PROJECT=2026001 node scripts/mango-last-transaction.mjs
```

รันเปล่าๆ จะพิมพ์รายชื่อโครงการพร้อมรหัส `pre_event2` ที่บัญชีนั้นเห็น เพราะรหัสที่คัดลอกมาจาก URL
ของหน้าจอหนึ่งอาจไม่ใช่โครงการที่ต้องการ ถ้าได้ 0 แถว สคริปต์จะพิมพ์ HTTP status, content-type
และข้อความดิบ 300 ตัวแรกให้ดูว่าเป็นเพราะรหัสผิด สิทธิ์ไม่พอ หรือรูปแบบข้อมูลต่างจากที่คาด

สคริปต์จะพิมพ์ชื่อคอลัมน์ทั้งหมด คอลัมน์ที่เดาว่าเป็นรหัสยูนิต/สถานะ จำนวนแต่ละสถานะ และจำนวนยูนิตที่เป็น
Holding แล้วเขียน `mango-last-transaction.json` (ปิดบังชื่อลูกค้า/เบอร์โทรแล้ว)

### ผลการทดสอบ: endpoint นี้ไม่ใช่แหล่งข้อมูล

รันจริงกับทั้งสามโครงการแล้วได้คำตอบเดียวกันหมด

```json
{"success":true,"error":null,"data":{"last_edit":"2026-09-11T14:27:47+07:00"}}
```

`Api/Public/LastTransaction` คืนแค่เวลาที่ข้อมูลถูกแก้ครั้งล่าสุด เป็นตัวที่หน้าเว็บใช้ถามว่า
"ข้อมูลเปลี่ยนหรือยัง" ก่อนจะไปดึงของจริงจาก endpoint อื่น ไม่ได้ให้รายการยูนิต

รหัสโครงการที่บัญชี MG1 เห็น

| pre_event2 | โครงการ |
| --- | --- |
| `2017001` | Olympus City Garden |
| `2025007` | Lumina Luxury Pool Villa |
| `2026001` | Love It Wongamat Beach Pattaya |

### หา endpoint ตัวจริง

```bash
PROJECT=2026001 TRY=1 node scripts/mango-discover-endpoints.mjs
```

สคริปต์โหลดหน้า `rex_trn_sale/trn_sale_020100_show_units` มาอ่านโค้ด JS ในหน้า ดึงรายชื่อ endpoint
ที่หน้านั้นเรียก แยกว่าตัวไหนเป็นการอ่านและตัวไหนเป็นการเขียน แล้ว (เมื่อใส่ `TRY=1`) ลองยิงเฉพาะ
ตัวที่เป็นการอ่านด้วย GET เพื่อดูว่าตัวไหนคืนรายการยูนิตพร้อมสถานะ

ตัวกรองความปลอดภัย: ยิงเฉพาะ GET และข้าม endpoint ที่ชื่อมีคำว่า `_do`, `save`, `update`, `delete`,
`insert`, `cancel`, `approve` และคำอื่นที่ส่อว่าเป็นการเขียน (`WRITE_ENDPOINT_PATTERNS`)

สคริปต์ตรวจสามทางตามลำดับ

1. **ข้อมูลที่ฝังมากับหน้าเว็บโดยตรง** หน้า Mango หลายหน้าส่งข้อมูลมาในรูป ``name: JSON.parse(`[...]`)``
   แทนที่จะยิง AJAX (หน้า login ก็ส่งรายชื่อบริษัทมาแบบนี้) `extractEmbeddedJson()` อ่านชุดเหล่านี้
   แล้วรายงานชื่อ จำนวนแถว และคอลัมน์ ถ้าเจอชุดที่มีคอลัมน์ชื่อ room หรือ unit และเกิน 50 แถว
   จะนับจำนวนตามคอลัมน์สถานะให้เลย
2. **endpoint ที่โค้ดในหน้าเรียก**
3. **endpoint ในไฟล์ `.js` ที่หน้านั้นโหลด** (ค่าเริ่มต้น 80 ไฟล์ ปรับด้วย `SCRIPT_LIMIT` ปิดด้วย `SCRIPTS=0`)
   ไฟล์ถูกจัดลำดับให้ไฟล์ที่ชื่อเกี่ยวข้องกับหน้านั้นมาก่อน ตามด้วยไฟล์ของแอป แล้วค่อยไลบรารี
   เพราะโควตาการสแกนรอบแรกหมดไปกับ jQuery, Vue, lodash ทั้งที่ไฟล์ของหน้าเองอยู่ถัดจากนั้น

นอกจากนั้นยังพิมพ์เบาะแสอีกสองชุด

* **controller ที่ลงท้ายด้วย `_data`** Mango ตั้งชื่อเป็นคู่ หน้าจอคือ `rex_trn_sale/…`
  ส่วน endpoint ข้อมูลอยู่ใต้ `rex_trn_sale_data/…` ถ้า URL ถูกประกอบตอนรัน
  (`"rex_trn_sale_data/" + action`) ตัวจับแบบเข้มจะมองไม่เห็น ตัวค้นแบบหลวมจึงเก็บ prefix ไว้ให้
* **สตริงที่มีรหัสหน้าจออยู่ข้างใน** เช่น `020100` เพราะชื่อ action ของหน้านั้นมักมีรหัสเดียวกันฝัง
  (ปรับคำค้นด้วย `PAGE_TOKEN`)

ถ้ายังไม่เจอ ใช้ `SAVE_HTML=page.html` เพื่อเก็บ HTML ของหน้าไว้ดูเอง

**ข้อสำคัญ: endpoint ข้อมูลของ Mango เป็น POST ไม่ใช่ GET** `rex_trn_sale_data/BottomRequestNew`
ตอบ 404 ตอนยิงแบบ GET เพราะ route เป็น `[HttpPost]` สคริปต์ discover จึงไม่ลองยิงให้อัตโนมัติ
การยิง POST ไปที่ endpoint ที่ยังไม่รู้ว่าทำอะไรมีความเสี่ยงว่าจะเขียนข้อมูล ต้องยืนยันชื่อ action
จาก DevTools ก่อนเสมอ

`indexLastTransaction()` ใน `scripts/lib/mangoProbe.mjs` เดาชื่อคอลัมน์เองจากรายการใน `LAST_TX_UNIT_KEYS` /
`LAST_TX_STATUS_KEYS` เพราะยังไม่เคยเห็น schema จริง ถ้าผลรันบอกว่า "เดาไม่ได้" ให้เพิ่มชื่อคอลัมน์จริงลงใน
สองค่านั้น แล้วสถานะ Holding จะแมปเป็น `Booked` ของ Booking โดยอัตโนมัติ

**หมายเหตุ: ข้อนี้คลี่คลายแล้วในหัวข้อ 11** แหล่งข้อมูลจริงคือ `mapeditor/mapdata` ไม่ใช่ endpoint นี้
เดิมเคยเตือนไว้ว่าห้ามซิงก์ LOVEIT เพราะห้อง Holding จะถูกเปลี่ยนเป็น Available
ตอนนี้ตัวซิงก์อ่านสถานะจาก mapdata แล้ว จึงซิงก์ได้ตามปกติ

### ลำดับสถานะ Mango → Booking (ปรับแล้ว)

| Mango | Booking | หน้าเว็บแสดง |
| --- | --- | --- |
| ว่าง | Available | ว่าง |
| ยกเลิก | Available | ว่าง |
| Holding ("ฟรีโฮล") | Reserved | จองแล้ว |
| ใบจอง | Reserved | จองแล้ว |
| จองล่วงหน้า | Reserved | จองแล้ว |
| สัญญา | Booked | ขายแล้ว |
| ดาวน์ | Booked | ขายแล้ว |
| โอน | Booked | ขายแล้ว |

**ว่างเท่านั้นที่ยังขายได้ · ถือไว้แล้วคือ "จองแล้ว" · มีสัญญาแล้วคือ "ขายแล้ว"** — ดูหัวข้อ 12

## 10. ย่อรหัสห้อง (APOLLO323 → A323)

ตอนนำเข้าหลายอาคาร ระบบเติมชื่ออาคารหน้ารหัสห้องเพื่อกันเลขยูนิตชนกัน ทำให้ Olympus ได้รหัสยาวอย่าง
`APOLLO323` เครื่องมือย่อรหัสจะหาตัวนำหน้าที่สั้นที่สุดที่ยังไม่ซ้ำกันระหว่างอาคาร แล้วเปลี่ยนเป็น `A323`

* ในหน้า Room Management: เลือกโครงการ แล้วกดปุ่ม **Shorten unit codes** — จะแสดงรายการก่อนเสมอ ต้องยืนยันจึงจะเขียนจริง
* ผ่าน API: `POST /api/admin/rooms/renumber` body `{ project, dryRun: true }` เพื่อดูก่อน แล้วส่ง
  `{ project, confirm: "<ชื่อโครงการ>" }` เพื่อเขียนจริง

ข้อกำหนด: ถ้ามีรหัสชนกันจะไม่เขียนอะไรเลยและรายงานคู่ที่ชน, รหัสห้องรวม (`APOLLO809-810`) ถูกย่อตามปกติ,
รหัสที่ไม่ใช่รูปแบบ "ตัวอักษรแล้วตัวเลข" (เช่น `PLOT 7`) ถูกข้าม, ทุกการเปลี่ยนถูกบันทึกใน `RoomAudit`
และ `Building.code` ใน Project Management ถูกอัปเดตตาม


## 11. พบแล้ว: mapeditor/mapdata คือแหล่งข้อมูลยูนิต

หลังไล่หามาหลายรอบ endpoint ที่หน้ารายการยูนิตใช้จริงคือ

```
GET mapeditor/mapdata?pre_event2=<รหัสโครงการ>&status=&area=&floor=true
```

| พารามิเตอร์ | ความหมาย |
| --- | --- |
| `pre_event2` | รหัสโครงการ (`2026001` LOVEIT, `2017001` Olympus, `2025007` Lumina) |
| `status` | กรองสถานะ ค่าว่าง = ทุกสถานะ (หน้าเว็บส่ง `A` ตอนเปิดแท็บว่าง) |
| `area` | กรองอาคาร ค่าว่าง = ทุกอาคาร |
| `floor` | `true` = จัดกลุ่มตามชั้น |

ต้องส่ง `Referer` ของหน้ารายการยูนิตและ cookie `re_module=REWEB` ไปด้วย (ไคลเอนต์ทำให้แล้ว)

```bash
read -p  'Mango user: ' MANGO_USER
read -sp 'Mango pass: ' MANGO_PASS; echo
export MANGO_USER MANGO_PASS
PROJECT=2026001 node scripts/mango-map-data.mjs
```

สคริปต์พิมพ์จำนวนยูนิต คอลัมน์ทั้งหมดพร้อม % ที่มีค่า และแจกแจงค่าของคอลัมน์ที่มีค่าไม่กี่แบบ
ทำให้เห็นคอลัมน์สถานะและรหัสสถานะของ Mango ได้ทันที

### บทเรียนจากการไล่หา

| ที่ตรวจ | ผล |
| --- | --- |
| `Api/Public/LastTransaction` | คืนแค่ `{last_edit}` เป็นตัว polling ว่าข้อมูลเปลี่ยนหรือยัง |
| ข้อมูลฝังในหน้า HTML | ไม่มี หน้าเป็น Vue ที่มีแต่เทมเพลต |
| ไฟล์ `.js` ทั้ง 26 ไฟล์ | เจอเฉพาะ endpoint ตระกูล `rex_trn_sale_data` ที่เป็น POST |
| DevTools แท็บ Network | เจอ `mapeditor/mapdata` ภายในไม่กี่วินาที |

endpoint นี้อยู่ใต้ `mapeditor` ไม่ใช่ `rex_trn_sale_data` ตามที่คาดจากแบบแผนการตั้งชื่อ
การไล่หาจากโค้ดจึงหาไม่เจอ สำหรับหน้าจออื่นในอนาคต ให้เริ่มจาก DevTools ก่อนเสมอ


## 12. ตัวซิงก์ใช้ mapdata เป็นตัวตัดสินสถานะแล้ว

ตัวซิงก์ดึง `mapeditor/mapdata` ของทุกโครงการที่พบ แล้วเอาสถานะจากตรงนั้นมาทับสถานะที่คำนวณ
จาก `All_Transaction_Data` ซึ่งไม่มี Holding ปิดพฤติกรรมนี้ด้วย `MAP_STATUS=0`

การจับคู่ห้องใช้ "อาคาร::รหัสห้อง" ก่อน ถ้าไม่เจอจึงใช้รหัสห้องที่ไม่ซ้ำข้ามอาคาร
รหัสห้องถูกตัดตัวอักษรนำหน้าออกทั้งสองฝั่ง (`A101` กับ `101` จึงจับคู่กันได้)

### รหัสสถานะ (ยืนยันกับ LOVEIT แล้ว)

คอลัมน์สถานะคือ `unitstatus` เป็นรหัสตัวเดียว ไม่ใช่ข้อความ
รันกับโครงการ 2026001 ได้ 724 แถว (723 ยูนิต + 1 แถวหน่วยวัด) และจำนวนตรงกับหน้าจอ Mango ทุกช่อง

| `unitstatus` | ความหมาย | จำนวน | Booking | หน้าเว็บแสดง |
| --- | --- | --- | --- | --- |
| `0` | ว่าง | 530 | Available | ว่าง |
| `H` | Holding ("ฟรีโฮล") | 47 | Reserved | จองแล้ว |
| `B` | ใบจอง | 29 | Reserved | จองแล้ว |
| `P` | จองล่วงหน้า | 18 | Reserved | จองแล้ว |
| `C` | สัญญา | 17 | Booked | ขายแล้ว |
| `D` | ดาวน์ | 100 | Booked | ขายแล้ว |
| `T` | โอน | 777 | Booked | ขายแล้ว |

`status=A` ที่เห็นใน URL ของหน้าเว็บเป็น**ค่ากรอง ไม่ใช่รหัสสถานะ** (รหัสจริงไม่มี `A` เลย)
จึงไม่ได้ใส่ไว้ในตารางแปลง

### แยก "จอง" ออกจาก "ขายแล้ว" (ผู้ดูแลระบบกำหนด 2 พ.ย. 2026)

| กลุ่ม | รหัส Mango | Booking |
| --- | --- | --- |
| ยังขายได้ | `0` ว่าง (และ "ยกเลิก" ซึ่งห้องกลับมาว่างจริง) | `Available` |
| จองไว้ | `H` Holding · `B` ใบจอง · `P` จองล่วงหน้า | `Reserved` |
| ขายแล้ว | `C` สัญญา · `D` ดาวน์ · `T` โอน | `Booked` |

เหตุที่แยก: การยุบทุกอย่างเป็น `Booked` ทำให้ห้องที่เพิ่งออกใบจองกับห้องที่โอนกรรมสิทธิ์ไปแล้ว
หน้าตาเหมือนกันเป๊ะ มองจากหน้าจอไม่ออกว่าห้องไหนยังพลิกกลับมาขายได้ และเวลาเทียบกับ Mango
ห้องกลุ่มนี้ขึ้นว่า "ไม่ตรงกัน" ทุกรอบทั้งที่ข้อมูลสองฝั่งตรงกันดี (Marina 42 ห้องจาก 69 ที่ต่างกัน)

**ความปลอดภัยไม่ได้ลดลง** `Reserved` อยู่ใน `ACTIVE_STATUSES` เหมือน `Booked` และหน้าจอง
ให้กดเลือกได้เฉพาะ `Available` กับ `Waiting Payment` ห้อง `Reserved` จึงยังกดจองไม่ได้
ต่างกันแค่สีและคำที่แสดง (`Reserved` ส้ม · `Booked` แดง "SOLD")
`resolveAvailability()` ที่คุมการออกใบเสนอราคาก็ยังผ่านเฉพาะ `Available` เท่านั้น

**กติกาเดิม (6 ต.ค. – 2 พ.ย. 2026)** ทุกสถานะที่ไม่ใช่ `0` ขึ้นว่า "ขายแล้ว" ทั้งหมด
และก่อนนั้นอีก `H`/`B` ลงเป็น `Reserved` ส่วน `C` ลงเป็น `Waiting Payment` ("รอชำระเงิน")
ซึ่งเป็นต้นเหตุของกับดักหมดอายุ 10 นาทีในหัวข้อ 14

> **รอบแรกหลังเปลี่ยนห้องจะขยับเยอะ** ห้องที่ Mango ถือ `H`/`B`/`P` อยู่จะเปลี่ยนจาก `Booked`
> เป็น `Reserved` ทุกห้อง (LOVEIT ประมาณ 103 ห้อง) ให้รัน `DRY_RUN=1` ดูก่อนทุกครั้ง

สถานะ `Reserved` / `Waiting Payment` / `Pending` ยังใช้ได้อยู่ แต่มาจากการตั้งเองในหน้า Room Manager
ไม่ได้มาจากการซิงก์ Mango อีก ผลพลอยได้คือ **ไม่มีสถานะจาก Mango ที่ตกอยู่ใน `HOLD_STATUSES` แล้ว**
จึงไม่เกิดอาการห้องเด้งกลับเป็นว่างทุก 10 นาทีตามที่เคยเจอในหัวข้อ 14

`proposeBookingStatus()` ของชุดธุรกรรมใช้กติกาเดียวกัน ไม่งั้นห้องที่ `mapdata` ไม่มี
(เช่น LOVEIT ตึก D ห้อง xx16 แปดห้อง) จะขึ้น "จองแล้ว" ขณะที่ห้องอื่นสถานะเดียวกันขึ้น "ขายแล้ว"

> **รอบแรกหลังเปลี่ยนจะติดเพดาน `MAX_CONFLICTS=50`** ห้องที่ Booking ถือเป็น `Reserved`/`Waiting Payment`
> อยู่แล้วทุกห้องจะถูกนับเป็น "ทับการจอง" (ประมาณ 90 ห้องที่ LOVEIT) สคริปต์จะหยุดโดยไม่เขียนอะไรเลย
> ต้องรันมือครั้งเดียวด้วย `MAX_CONFLICTS=0` ก่อน รอบถัดไปสถานะตรงกันแล้วจะไม่นับเป็นการทับอีก

### คอลัมน์อื่นที่ใช้

| คอลัมน์ | ใช้เป็น |
| --- | --- |
| `room` | เลขห้อง — **ไม่ใช่ `refcode`** ซึ่งเป็นรหัสอ้างอิงรายยูนิต |
| `area` / `area_name` | อาคาร (LOVEIT มี A, B, C, D) |
| `floor` | ชั้น |
| `style_name` | แบบห้อง (1 สตูดิโอ / 1 ห้องนอน / 2 ห้องนอน) |
| `land_space_final` | **พื้นที่ (ตร.ม.)** — ใช้ซิงก์ ส่วน `land_space` เป็นพื้นที่ตั้งต้น |
| `holding_exp_date` | วันหมดอายุของ Holding (มีค่าเฉพาะห้องที่ถือ Holding อยู่) |

`unitcode` มีค่าแค่แถวเดียวและเก็บหน่วยวัด (`ตร.ม.`) ไม่ใช่รหัสห้อง
`pickKey()` จึงเลือกคอลัมน์จากอัตราการมีค่า ไม่ใช่แค่ตัวแรกที่ไม่ว่าง

### รหัสที่พบเพิ่มจากโครงการอื่น

รันกับทั้งสามโครงการ (1,839 ยูนิต) พบอีกสองรหัส

| รหัส | จำนวน | พบที่ | Booking |
| --- | --- | --- | --- |
| `T` | 776 | Olympus, Lumina | Booked (ขายแล้ว) |
| `P` | 15 | — | Reserved (จองแล้ว) |

ทั้งสองรหัสผู้ดูแลระบบยืนยันให้ถือเป็นขายแล้ว

### ค่าเริ่มต้น: ซิงก์สถานะเท่านั้น

`FIELDS` ค่าเริ่มต้นคือ `status` — **ไม่ซิงก์ทั้งพื้นที่และราคา** (ผู้ดูแลระบบกำหนด 5 ต.ค. 2026)

#### ทำไมเลิกซิงก์พื้นที่

พื้นที่ใน Mango มีสองค่าที่ไม่ตรงกันเอง

| ชุดข้อมูล | คอลัมน์ | ใครใช้ |
| --- | --- | --- |
| `mapeditor/mapdata` | `land_space_final` | ตัวซิงก์นี้ (unit master ไม่ส่งพื้นที่มาเลย) |
| transaction / unit master | `land_space` | ไฟล์ราคา/พื้นที่ที่นำเข้าผ่าน Room Manager |

ตัวอย่างที่ยืนยันแล้ว: LOVEIT **A115** mapdata บอก **52** ชุดธุรกรรมบอก **50**
นำเข้า 50 ตอนเย็น ซิงก์รอบ 09:00 เขียน 52 ทับ — วนอยู่แบบนั้นทุกวัน
พื้นที่ยังถูกใช้คำนวณสัดส่วนโควตาต่างชาติ 49% ด้วย การเขียนทับไปมาจึงกระทบตัวเลขนั้นโดยตรง

**ตอนนี้พื้นที่เป็นของฝั่ง Booking** (นำเข้าเอง) จนกว่าข้อมูลสองชุดของ Mango จะตรงกัน
ถ้าแก้ `land_space_final` ใน Mango ให้ตรงแล้ว เปิดซิงก์พื้นที่กลับได้ด้วย `FIELDS=status,size`

เปิดเป็นรายรอบเพื่อดูว่าจะเปลี่ยนอะไร (ไม่เขียน):

```bash
DRY_RUN=1 FIELDS=status,size PROJECTS="Project LOVEIT" REPORT=/tmp/sync.json node scripts/sync-mango-rooms.mjs
```

พื้นที่ถือว่าเท่ากันเมื่อต่างกันไม่ถึง 0.01 ตร.ม. เพราะสองระบบเก็บทศนิยมคนละจำนวนตำแหน่ง
ถ้าปิด `MAP_STATUS=0` ก็จะไม่มีข้อมูลพื้นที่ให้ซิงก์ด้วย

**ไม่ซิงก์ layout** เพราะ dry run พบว่าจะเปลี่ยน LOVEIT ยกโครงการ 722 ห้อง ซึ่งเป็นเรื่องชื่อไม่ตรงกันล้วนๆ

```
Project LOVEIT/A/A113  type: "1 สตูดิโอ" → "Studio"
Project LOVEIT/A/A110  type: "1 ห้องนอน" → "1 Bedroom"
```

Booking เก็บประเภทห้องเป็นภาษาไทยตามที่นำเข้ามา ส่วน `MANGO_TYPE_MAP` แปลงเป็นภาษาอังกฤษ
ทั้งสองฝั่งถูกต้องทั้งคู่ การซิงก์จึงจะเขียนทับไปมาโดยไม่ได้ประโยชน์

**ไม่ซิงก์ราคา** จึงไม่กระทบราคาแยกตามโควตา (TC/FQ/TQ) ที่ตั้งไว้ในแต่ละโครงการ

เปิดเพิ่มได้เมื่อต้องการ: `FIELDS=status,size` หรือ `FIELDS=status,size,price,layout`

### ข้อสังเกตที่ควรตรวจเอง

`Project LUMINA/LUMINA/PLOT 69` Mango บอกว่าเป็น Cosmica Villa แต่ Booking บอกว่า Bliss Love Villa
และราคาต่างกัน 621,000 บาท นี่เป็นข้อมูลต่างกันจริง ไม่ใช่เรื่องชื่อ ควรตรวจว่าฝั่งไหนถูก

### กติกาสำคัญ: ไม่เดาสถานะ

`MANGO_MAP_STATUS` มีเฉพาะค่าที่ยืนยันแล้ว นอกจากรหัสข้างบนยังรับข้อความไทย/อังกฤษไว้เผื่อ
endpoint อื่นส่งมาเป็นคำ (ว่าง, ยกเลิก, Holding/ฟรีโฮล, ใบจอง, สัญญา, ดาวน์, โอน, จองล่วงหน้า)

สถานะที่ไม่อยู่ในตารางนี้จะ **ไม่ถูกซิงก์** ห้องนั้นคงสถานะเดิมใน Booking ไว้
และสคริปต์รายงานว่าเจอค่าอะไรกี่ห้อง เมื่อยืนยันความหมายแล้วค่อยเพิ่มลง `MANGO_MAP_STATUS`

การรวมทุกสถานะที่ไม่ว่างเป็น "ขายแล้ว" ไม่ขัดกับกติกานี้ — ทั้งเจ็ดรหัสยืนยันความหมายแล้ว
สิ่งที่เปลี่ยนคือปลายทางใน Booking ไม่ใช่การเดาว่ารหัสที่ไม่รู้จักหมายถึงอะไร

ที่ทำแบบนี้เพราะการเดาผิดหนึ่งค่าอาจเปลี่ยนห้องที่ขายแล้วให้กลายเป็นว่าง ซึ่งแย่กว่าการไม่ซิงก์

### ลำดับการรัน

```bash
# 1. ดูว่า mapdata ให้สถานะอะไรบ้าง
PROJECT=2026001 node scripts/mango-map-data.mjs

# 2. ดูว่าซิงก์จะเปลี่ยนอะไร (ไม่เขียน)
DRY_RUN=1 REPORT=sync-report.json node scripts/sync-mango-rooms.mjs

# 3. ซิงก์จริง
node scripts/sync-mango-rooms.mjs
```

ขั้นที่ 2 จะพิมพ์จำนวนห้องที่จับคู่ได้ จำนวนที่สถานะถูกแก้ให้ถูกต้อง และสถานะที่ยังไม่รู้จัก
ตรวจให้แน่ใจว่าจำนวน Holding ตรงกับหน้าจอ Mango ก่อนรันขั้นที่ 3


## 13. ตรวจสถานะห้องกับ Mango ก่อนออกใบเสนอราคา

ตัวซิงก์ทำงานวันละ 4 รอบ ระหว่างรอบ ห้องอาจถูกขายไปแล้วใน Mango แต่ Booking ยังขึ้นว่าว่างอยู่
ถ้าออกใบเสนอราคาตอนนั้นจะเสนอห้องที่ขายไปแล้ว ระบบจึงถาม Mango สดๆ ก่อนทุกครั้ง

### ทำงานอย่างไร

`server/lib/mangoAvailability.ts` ดึง `mapeditor/mapdata` ตัวเดียวกับที่ตัวซิงก์ใช้
จึงตีความสถานะเหมือนกันเสมอ ไม่มีทางที่สองที่จะแปลสถานะต่างกัน

* จับคู่ห้องด้วย `อาคาร::รหัสห้อง` ก่อน (ดึงชื่ออาคารจากฐานข้อมูล Booking ให้เอง)
  ถ้าไม่เจอจึงใช้รหัสห้องที่ไม่ซ้ำข้ามอาคาร
* รหัสโครงการ `pre_event2` อ่านจาก Mango เอง ไม่ได้ฝังไว้ในโค้ด
* แคชผลไว้สั้นๆ (ค่าเริ่มต้น 2 นาที) เพื่อไม่ให้ยิง Mango ทุกครั้งที่กดปุ่ม

### จุดที่ตรวจ

| จุด | พฤติกรรม |
| --- | --- |
| `POST /api/quotations` | ห้องไม่ว่าง → ตอบ 409 ไม่บันทึกใบเสนอราคา |
| `GET /api/quotations/room-status` | ให้หน้าจอเรียกล่วงหน้า เพื่อเตือนตั้งแต่เลือกห้อง |
| หน้าจอใบเสนอราคา | แสดงแถบเตือนใต้ช่องเลือกห้อง และไม่ออกไฟล์ PDF ถ้าเซิร์ฟเวอร์ปฏิเสธ |

### ตัวแปรแวดล้อม

| ตัวแปร | ค่าเริ่มต้น | ความหมาย |
| --- | --- | --- |
| `MANGO_CHECK` | `on` | `off` = ไม่ตรวจเลย · `strict` = ตรวจไม่ได้ก็ไม่ให้ออกใบเสนอราคา (ตอบ 503) |
| `MANGO_CHECK_TTL_MS` | `120000` | อายุแคชสถานะต่อโครงการ |
| `MANGO_CHECK_TIMEOUT_MS` | `15000` | timeout ของการเรียก Mango |

ค่าเริ่มต้น `on` เลือกไว้เพื่อไม่ให้การขายหยุดเมื่อ Mango ล่ม: ถ้าเรียกไม่ได้จะยอมให้ออกใบเสนอราคา
แล้วบันทึกคำเตือนลง log ส่วน `strict` เหมาะกับช่วงที่ยอมให้ขายซ้ำไม่ได้เลย

### สิ่งที่ต้องตั้งค่าเพิ่มบน Cloud Run

**บริการเว็บต้องมีบัญชี Mango ด้วย** เดิมมีแค่ Cloud Run Job ถ้าไม่ตั้ง ระบบจะข้ามการตรวจ
และบันทึก log ว่า "ยังไม่ได้ตั้งค่าบัญชี Mango ให้บริการเว็บ"

```bash
gcloud run services update booking --region=asia-southeast1 \
  --update-secrets=MANGO_USER=mango-sync-user:latest,MANGO_PASS=mango-sync-password:latest
```

service account `booking-run` มีสิทธิ์อ่าน secret ทั้งสองอยู่แล้ว (ทำไว้ตอนตั้ง Job)

คำสั่งข้างบนใช้ตอนตั้งครั้งแรกหรือตอนแก้ด่วน ส่วนการ deploy ปกติ `cloudbuild.yaml` ใส่ให้เองแล้ว

> `--set-secrets` **แทนที่รายการ secret ทั้งหมด ไม่ใช่เพิ่มเข้าไป** ถ้าเพิ่ม secret ใหม่ให้บริการ
> ต้องใส่ในบรรทัด `--set-secrets` ของ `cloudbuild.yaml` ด้วย ไม่งั้น deploy ครั้งถัดไปจะลบทิ้งเงียบๆ
> และการตรวจก่อนออกใบเสนอราคาจะหยุดทำงานโดยไม่มีใครรู้


## 14. กับดัก: สถานะที่หมดอายุเองกับสถานะที่ซิงก์เขียน

หลังเปิดซิงก์จริง ห้องที่ Mango บอกว่า "สัญญา" (รหัส `C`) ถูกเขียนเป็น `Waiting Payment`
แล้วหายไปเป็น `Available` ภายในไม่กี่นาที วนแบบนี้ทุกรอบ

สาเหตุคือ `expireStaleHolds()` ใน `server/routes/rooms.ts` ทำงานทุกครั้งที่มีคนเรียก `/api/rooms`
และคืนห้องที่ค้างสถานะ `Pending` หรือ `Waiting Payment` เกิน 10 นาทีให้กลับเป็น `Available`
พร้อม**ล้างชื่อลูกค้า เบอร์โทร เลขที่จอง เซลส์ เอเจนซี่ และโควตาทิ้ง**

กลไกนี้ถูกออกแบบมาสำหรับการกันห้องระหว่างเซลส์ทำรายการ ซึ่งควรหมดอายุเร็ว
แต่สถานะเดียวกันนี้ตัวซิงก์ก็เขียน และของ Mango เป็นสถานะระยะยาว ไม่ใช่ของค้าง

**แก้แล้ว** `isStaleHold()` ใน `server/lib/rooms.ts` ปล่อยเฉพาะห้องที่มีร่องรอยการทำรายการจริง
คือมีชื่อลูกค้า เบอร์โทร เลขที่จอง หรือถูกล็อกโดยผู้ใช้ ห้องที่ไม่มีอะไรเลยคือสถานะที่ระบบอื่นเขียนไว้
จึงไม่ถูกปล่อย

| สถานะห้อง | มีข้อมูลลูกค้า | ค้างเกิน 10 นาที | ผล |
| --- | --- | --- | --- |
| Waiting Payment | มี | ใช่ | ปล่อยกลับเป็น Available (พฤติกรรมเดิม) |
| Waiting Payment | ไม่มี | ใช่ | คงไว้ — ตัวซิงก์เขียนไว้ |
| Pending | มี | ยังไม่ถึง | คงไว้ |
| Reserved / Booked | อะไรก็ตาม | อะไรก็ตาม | ไม่เกี่ยว ไม่มีวันหมดอายุ |

> **ตั้งแต่ 6 ต.ค. 2026 กับดักนี้เกิดจากการซิงก์ไม่ได้อีก** รหัส `C` (สัญญา) แมปเป็น `Booked` แล้ว
> ไม่ใช่ `Waiting Payment` จึงไม่มีสถานะไหนจาก Mango ที่ตกอยู่ใน `HOLD_STATUSES` — ดูหัวข้อ 12
> `isStaleHold()` ยังอยู่เพราะสถานะกลุ่มนี้ยังตั้งเองในหน้า Room Manager ได้

**บทเรียนสำหรับการแมปสถานะในอนาคต** ก่อนแมปสถานะของ Mango เข้าสถานะของ Booking
ต้องดูก่อนว่าสถานะปลายทางมีกลไกหมดอายุอัตโนมัติหรือไม่ `Pending` และ `Waiting Payment` มี
ส่วน `Reserved` และ `Booked` ไม่มี นี่เป็นเหตุผลเดียวกับที่ Holding ของ Mango ไม่เคยถูกแมปเป็น
`Pending` (เดิมแมปเป็น `Reserved` ตอนนี้เป็น `Booked` ตามหัวข้อ 12 — ทั้งสองค่าไม่มีวันหมดอายุ)

## 15. โครงการไหนอยู่บริษัทไหนใน Mango

Mango แยกข้อมูลตามบริษัท (`maincode`) ตอนล็อกอิน เข้าผิดบริษัทจะไม่เห็นโครงการนั้นเลย
และสคริปต์จะหยุดพร้อมพิมพ์ชื่อโครงการที่บริษัทนั้นมีจริงให้ดู

| maincode | บริษัท | โครงการที่มี (ชื่อฝั่ง Mango) | ชื่อฝั่ง Booking |
| --- | --- | --- | --- |
| `MG1` | ไชยธนินทร์ | Olympus City Garden · Love It Wongamat Beach Pattaya - D · Lumina Luxury Pool Villa | OLYMPUS · Project LOVEIT · Project LUMINA |
| `MG2` | ซัน ไลท์ 9 | Harmonia City Garden Pattaya -Diamond | HARMONIA |
| `MG3` | มาริน่า โกลเด้น เบย์ วิคทอเรีย | Marina Golden Bay | MARINA GOLDEN BAY VICTORIA |
| `MG4` | โกลบอล ท็อป กรุ๊ป | City Garden Tower 2621 | ยังไม่ได้แมป |
| `MG5` | มาริน่า เอลย่า | — | — |
| `MG6` | มาริน่า เจนีวา | — | — |

(สำรวจเมื่อ 2 พ.ย. 2026 ด้วยบัญชี service account ที่ใช้ซิงก์)

**Mango ต่อท้ายชื่อโครงการด้วยชื่อตึกหนึ่งตึก** (`- D`, `-Diamond`) แต่โครงการเดียวนั้น
ครอบคลุมทุกตึก — LOVEIT ชื่อ "... - D" แต่มีครบทั้ง A/B/C/D เช่นเดียวกับ Harmonia
อย่าเข้าใจผิดว่า Mango แยกโครงการเป็นรายตึก

ชื่อที่แปลงไว้แล้วอยู่ใน `MANGO_PROJECT_MAP` (`scripts/lib/mangoProbe.mjs`)
**ตารางนี้เทียบด้วยชื่อโครงการอย่างเดียว ไม่ได้ดูว่าล็อกอินบริษัทไหนอยู่** ถ้าวันหนึ่ง
มีสองบริษัทที่โครงการชื่อซ้ำกัน ต้องเปลี่ยนกุญแจเป็น maincode + ชื่อ

## 16. Marina: รวมห้องเป็นยูนิตเดียวตาม Mango

`scripts/merge-mango-rooms.mjs` — **ไม่เขียนอะไรจนกว่าจะใส่ `APPLY=1` พร้อม `CONFIRM`**

### ปัญหา

Marina ขายห้องที่อยู่ติดกันรวมเป็นยูนิตเดียวหลายรายการ Mango บันทึกเป็นรหัสเดียว
เช่น `2024-2025` หรือ `4501-4502-4503` แต่ฝั่ง Booking ยังเป็นห้องแยกกันอยู่ ผลคือ

- เทียบกับ Mango ไม่ติดทุกรอบ (Mango มี 49 ห้องที่ Booking ไม่มี · Booking มี 44 ห้องที่ Mango ไม่มี
  ซึ่งส่วนใหญ่เป็นคู่ของเรื่องเดียวกัน)
- **ห้องที่ถูกกลืนไปแล้วยังกดจองได้** ทั้งที่ขายรวมไปแล้ว

ผลการเทียบจริง (2 พ.ย. 2026 — Mango 702 ห้อง · ผัง 686 ห้อง · Booking 697 ห้อง)

| เรื่อง | จำนวน |
| --- | --- |
| Mango รวมไว้ Booking รวมแล้วเหมือนกัน | 11 ยูนิต (`622-623` … `2308-2309`) |
| Mango รวมไว้ แต่ Booking ยังขายแยกกัน | 11 ยูนิต / 26 ห้อง |
| ห้องฝั่ง Booking ที่เก็บชื่ออาคารเป็น `VICTORIA` แทน `MGB` | 18 ห้อง |
| ในนั้นเป็นห้องที่เคยถูกกลืนและคนทำเครื่องหมายไว้ในรหัสห้องเอง | 7 ห้อง |

ชื่ออาคารฝั่ง Booking: `MGB` 679 ห้อง · `VICTORIA` 18 ห้อง — ฝั่ง Mango ใช้ `VICTORIA` ทั้งโครงการ
แต่ `MANGO_BUILDING_MAP` แปลงเป็น `MGB` อยู่แล้ว จึงต้องแก้ 18 ห้องนี้ให้ตรงฝูงใหญ่

### สิ่งที่สคริปต์ทำ

1. **เปลี่ยนรหัสห้องที่เก็บไว้เป็นรหัสรวมของ Mango** (`2024` → `2024-2025`)
   ตามที่ผู้ดูแลระบบสั่ง: รวมเป็นห้องเดียวแต่ยังเห็นเลขห้องเดิมครบทุกห้อง
   **ขนาดและราคาเอาจาก Mango** (ราคาแยกโควตา TC/FQ/TQ ด้วย `PRICE_MODE` กติกาเดียวกับตัวซิงก์)
2. **ปิดห้องที่ถูกกลืน** — ตั้งสถานะเป็น `Reserved` และเติมคำว่า `NO ACTIVE` ในหมายเหตุ
3. **แก้ชื่ออาคาร** `VICTORIA` → `MGB` ให้ตรงกับที่ `MANGO_BUILDING_MAP` แปลงไว้ฝั่ง Mango
4. **ปิดห้องที่เคยถูกกลืนแต่ยังปิดไม่สนิท** — ปิดด้วย `CLOSE_ORPHANS=0`
5. **ปรับขนาด/ราคาของยูนิตที่รวมไว้แล้ว** ให้ตรง Mango — เฉพาะสองช่องนี้ ไม่แตะอย่างอื่น

> **ทำไมไม่ใช้ตัวซิงก์ปกติกับข้อ 5** `FIELDS=size,price` ของ `sync-mango-rooms.mjs`
> แตะ**ทุกห้องที่ราคาต่างกัน** ซึ่งที่ Marina คือ 213 ห้องทั่วโครงการ ไม่ใช่แค่ยูนิตที่รวมแล้ว
> ส่วนที่ผู้ดูแลระบบสั่งคือ "ขนาดราคาเอาจาก Mango" ของห้องที่รวม จึงทำในสคริปต์นี้ให้แคบไว้

เขียนผ่าน `PATCH /api/admin/rooms/:id` ทีละห้อง จึงได้ประวัติการแก้ (`RoomAudit`)
และการกันแก้ทับกัน (`version`) ตามปกติ — ไม่ยิง SQL ตรงและไม่ลบห้องทิ้ง

### ทำไม "ปิดไว้" ต้องเป็น `Reserved` + `NO ACTIVE`

| วิธี | ผล |
| --- | --- |
| `Status = Reserved` | **ล็อกได้จริง** — หน้าจองให้กดเลือกได้เฉพาะ `Available` กับ `Waiting Payment` |
| เติม `NO ACTIVE` ในหมายเหตุ | `unifiedStatus()` คืน `NO_ACTIVE` ทับสถานะ จึงไม่โป่งทั้งยอด "จอง" และยอด "ขายแล้ว" |
| ไม่แตะรหัสห้องที่ถูกกลืน | ประวัติการแก้และใบจองเก่ายังอ่านรู้เรื่อง |

ที่ไม่เลือก

- `Booked` — รายงานที่นับจาก `status` ดิบจะเห็นเป็น "ขายแล้ว" ยอดขายโป่ง
- `Pending` — หน้าเว็บมีตัวคืนสถานะ `Pending` ที่ค้างเกิน 10 นาทีกลับเป็น `Available` เอง
  ห้องจะเปิดขายขึ้นมาใหม่ (ดูหัวข้อ 14)
- `Type = Lobby` — หน้า `RoomDetailsModal` กันไว้ แต่การกดเลือกจากตารางหน้าแรกดูแค่สถานะ
  จึงยังกดได้ และยังทำให้แบบห้องจริงหายไป
- ลบห้องทิ้ง — ประวัติหายและกู้ไม่ได้ ถ้าภายหลังอยากเลิกรวมก็เปิดกลับไม่ได้

### เครื่องหมายในรหัสห้องไม่มีใครอ่าน

Marina มี 7 ห้องที่คนเคยทำเครื่องหมายไว้ใน**รหัสห้อง**เองว่าถูกรวมไปแล้ว:
`907 NO ACTICE`, `1409 NO ACTIVE`, `1503 NO ACTIVE`, `2005- NO ACTIVE`, `2007- NO ACTIVE`,
`2203 -NO ACTIVE`, `2309- NO ACTIVE` (สะกดไม่เหมือนกันเลยทั้งเจ็ดห้อง)

**เครื่องหมายนี้ไม่มีโค้ดส่วนไหนอ่าน** — หน้าจองดูแต่ `Status` และรายงานดู `Note` ผ่าน
`unifiedStatus()` ห้องพวกนี้จึงยังกดจองได้ถ้าสถานะเป็น `Available`
สคริปต์ปิดให้สนิท: ตั้งสถานะเป็น `Reserved` (ถ้ายังขายได้) และเติม `NO ACTIVE` ลงหมายเหตุ
ไม่แก้รหัสห้อง เพราะเป็นร่องรอยที่คนเคยทำไว้และยังใช้ไล่เทียบของเดิมได้

> สังเกตว่าอีก 4 ยูนิตจาก 11 ยูนิตที่รวมแล้ว ไม่มีห้องคู่เหลืออยู่เลย — คนก่อนหน้านี้ลบทิ้ง
> ทำให้ประวัติหาย วิธีของสคริปต์นี้คือปิดไว้ ไม่ลบ

**ฝั่ง Mango ใช้กติกาเดียวกัน** ชุดธุรกรรม (`All_Transaction_Data`) ยังเก็บห้องที่ถูกกลืนไว้
ด้วยรหัสต่อท้ายว่า `-no active` (`2903-no active`, `4502-no active` — 19 ห้องที่ Marina)
ขณะที่ผัง `mapeditor/mapdata` มีแต่รหัสรวม นี่คือสาเหตุที่ชุดธุรกรรมมี 702 ห้องแต่ผังมี 686 ห้อง
ห้องกลุ่มนี้จับคู่กับ Booking ไม่ติดโดยธรรมชาติ และขึ้นในรายงานว่า "ไม่พบใน mapdata" ทุกรอบ

Mango เลือกห้องที่ "ตาย" ไม่เหมือนสคริปต์นี้เสมอ (Mango ทำเครื่องหมายที่ `2903` ส่วนสคริปต์
เก็บ `2903` ไว้เพราะใบจองอยู่ห้องนั้น) ผลปลายทางเหมือนกันเพราะรหัสห้องที่เก็บไว้ถูกเปลี่ยน
เป็นรหัสรวมอยู่แล้ว ต่างแค่ว่าแถวไหนในฐานข้อมูลเหลืออยู่ — เลือกแถวที่ถือใบจองไว้ปลอดภัยกว่า

### หนึ่งยูนิต = หนึ่งใบจอง แม้บันทึกไว้ทุกห้อง

ยูนิตที่ขายรวมไปแล้วมักถูกบันทึกเป็น**ใบจองใบเดียวกระจายอยู่ทุกห้องย่อย** (ชื่อลูกค้า เบอร์โทร
เลขที่จองเดียวกันทั้ง 2–3 ห้อง) การรวมจึงไม่ทำให้ใบจองหาย สคริปต์ตัดสินด้วยลายนิ้วมือของใบจอง
(เลขที่จอง + ชื่อ + เบอร์โทรที่ตัดอักขระคั่นออก) ไม่ใช่ดูแค่สถานะ

| สิ่งที่เจอ | ผล |
| --- | --- |
| ทุกห้องเป็นใบจองใบเดียวกัน | รวมได้ · เก็บห้องที่ถือใบจอง |
| มีข้อมูลลูกค้าห้องเดียว | รวมได้ · เก็บห้องนั้น |
| ไม่มีข้อมูลลูกค้าเลย มีแต่สถานะที่ตัวซิงก์เขียนไว้ | รวมได้ · ไม่มีอะไรต้องรักษา |
| **ใบจองคนละราย** ตั้งแต่สองห้อง | **ไม่เดา** รายงานเลขที่จองให้คนตัดสิน แล้วข้ามยูนิตนั้น |

รายงานบอกแค่เลขที่จอง ไม่พิมพ์ชื่อลูกค้าลง log (กติกาเดียวกับตัวซิงก์)

### รหัสห้องรวมคงตัวอักษรตึกไว้

Mango เก็บรหัสห้องรวมเป็นตัวเลขล้วน (`819-820`) แต่ LOVEIT ใช้รหัสแบบ `A819` / `B1201`
ที่ตัวอักษรคือตึก ถ้าเอารหัสของ Mango มาใช้ตรงๆ ห้องรวมจะกลายเป็นห้องเดียวในโครงการ
ที่ไม่มีตัวอักษรนำหน้า ผิดจากห้องอื่นทั้งโครงการ และหลุดลำดับเวลาเรียง
(`compareRoomCodes()` เรียงตามคำนำหน้าก่อน)

สคริปต์จึงคงตัวอักษรของห้องที่เก็บไว้ → **`A819-820`** ซึ่งยังจับคู่กับ Mango ได้
เพราะ `comparableCode()` ตัดตัวอักษรนำหน้าออกทั้งสองฝั่งอยู่แล้ว
โครงการที่รหัสห้องเป็นตัวเลขล้วน (Marina) ไม่มีคำนำหน้า ผลจึงเหมือนเดิมทุกประการ

### ลำดับการเขียนและการกันพลาด

- **ปิดห้องที่ถูกกลืนก่อน** แล้วจึงเปลี่ยนรหัสห้องที่เก็บไว้ — ถ้าทำกลับกันแล้วคำสั่งปิดพลาด
  จะเหลือห้องที่ยังเปิดขายคู่กับยูนิตรวม = เสี่ยงขายซ้ำ
- ห้องที่ต้องทั้งเปลี่ยนชื่ออาคารและเปลี่ยนรหัสห้อง ได้คำสั่งเดียว ไม่งั้นคำสั่งที่สองชน 409
- **ห้องที่ถือการจองอยู่จะถูกเลือกให้เป็นห้องที่เก็บไว้** ข้อมูลลูกค้าจะได้ไม่ไปค้างบนห้องที่ปิด
- มีการจองค้างมากกว่าหนึ่งห้องในยูนิตเดียว → **ไม่เดา** รายงานให้คนตัดสินแล้วข้ามยูนิตนั้น
- Booking มีทั้งห้องรวมและห้องย่อยพร้อมกัน → ข้อมูลซ้ำกันเอง ไม่แตะ
- Mango มีห้องรวมที่ Booking ไม่มีห้องย่อยเลย → รายงานอย่างเดียว **ไม่สร้างห้องใหม่**
- **รันซ้ำได้** ห้องที่รวมไปแล้วขึ้นว่า "รวมไว้และตรงกันทุกอย่างแล้ว" และไม่เติมหมายเหตุซ้ำ
  ห้องย่อยที่ยังเหลืออยู่ข้างห้องรวม (`2025` อยู่ข้าง `2024-2025`) เป็นปลายทางที่ถูกต้อง
  เพราะสคริปต์ปิดไว้ ไม่ลบ — จะเตือนว่า "ข้อมูลซ้ำ" เฉพาะเมื่อห้องย่อยนั้น**ยังปิดไม่สนิท**
  (สถานะยังกดจองได้ หรือหมายเหตุไม่มีคำว่า `NO ACTIVE`) ซึ่งคือช่องขายซ้ำจริง
  รอบถัดๆ ไปจึงทำหน้าที่เป็นการตรวจย้อนด้วยว่าห้องที่ถูกกลืนทุกห้องยังปิดอยู่

### วิธีรัน

```bash
# Marina อยู่บริษัท MG3 ใน Mango (มาริน่า โกลเด้น เบย์ วิคทอเรีย) — ไม่ใช่ MG1
export MANGO_USER=… MANGO_PASS=… MANGO_MAINCODE=MG3
export BOOKING_TOKEN="…"   # DevTools › Console: localStorage.getItem("app_token")

# 1. ดูแผน ไม่เขียนอะไร
REPORT=/tmp/merge.json node scripts/merge-mango-rooms.mjs

# 2. ตรวจแผนในรายงานแล้วค่อยเขียนจริง
APPLY=1 CONFIRM="รวมห้องตาม Mango" node scripts/merge-mango-rooms.mjs
```

บัญชีที่ใช้ต้องมีสิทธิ์ `room.view`, `room.edit`, `room.price_edit` และ `room.status_edit`

| env | ค่าเริ่มต้น | ใช้ทำอะไร |
| --- | --- | --- |
| `PROJECT` | `MARINA GOLDEN BAY VICTORIA` | ทำทีละโครงการ |
| `BUILDING_RENAME` | `VICTORIA=MGB` | ชื่ออาคารที่ต้องแก้ให้ตรง Mango (`none` = ไม่แก้) |
| `PRICE_MODE` | `quota` | `quota` asking_price2 → TC/TQ · asking_price → FQ · โหมดเดิม: `ratio` คงส่วนต่างโควตา · `tc` เขียนเฉพาะราคาหลัก · `all` เท่ากันหมด |
| `FIELDS` | `size,price` | ช่องที่รับค่าจาก Mango · `none` = รวมห้องและปิดห้องอย่างเดียว ไม่แตะขนาด/ราคา |
| `CLOSE_ORPHANS` | เปิด | ปิดห้องที่เคยถูกกลืนแต่ยังปิดไม่สนิท (`0` = ไม่ทำ) |
| `MAX_UNITS` / `MAX_ROOMS` | `15` / `60` | แผนใหญ่กว่านี้หยุดไว้ก่อน (`0` = ไม่จำกัด) |
| `REPORT` | — | เขียนแผนละเอียดเป็นไฟล์ JSON |

### ผลกับหน้าจอ: Building Matrix ของ Marina

การไม่ลบห้องที่ถูกกลืนมีผลข้างเคียงกับตารางรูปทรงอาคาร (`src/lib/marinaMatrix.ts`)
ฐานข้อมูลมีทั้ง `2024-2025` (กินสองช่อง) และ `2025` (ชี้ไปที่ช่องที่สอง) ตัววางช่องเดิม
ทับช่อง `covered` ของห้องรวม แถวนั้นจึงพิมพ์ `<td>` **15–16 ช่อง** ขณะที่แถวอื่นมี 14
ตารางเลยเบี้ยวทั้งอาคาร — ชั้น 45 ที่มีห้องรวมสามห้องเบี้ยวมากสุด (16 ช่อง)

แก้ด้วยสามอย่าง

| แก้ | เหตุผล |
| --- | --- |
| เรียงลำดับการลงช่อง: ห้องรวม → ห้องเดี่ยวที่ขายอยู่ → ห้องที่ถูกปิด | ห้องรวมต้องได้ช่องของตัวเองก่อน |
| ตรวจว่าทุกช่องในแถบที่จะกิน**ว่างทั้งหมด** ไม่ใช่แค่ช่องแรก | เดิมเช็กแค่ `kind === "unit"` ปล่อยให้ทับ `covered` ได้ |
| `parseRoomCode()` และ `marinaUnit()` ใช้ **รหัสแรก** ของห้องรวม | `"20242025"` ทั้งก้อนให้ชั้น 202420 ห้องรวมจึงหลุดช่วงชั้นและไปอยู่ท้ายสุดเวลาเรียง |

ห้องที่ถูกปิดนับแยกเป็นสถานะ `INACTIVE` (เทา) ไม่ไปโป่งยอด "จอง" ในแถบสรุป
และถูกตัดออกจากผังรายชั้นของแท็บ Marina เพราะหมุดจะทับกับยูนิตรวมพอดี

### ตัวซิงก์ไม่แตะห้องที่ถูกปิดไว้

`planRoomSync()` ข้ามห้องฝั่ง Booking ที่มีคำว่า `NO ACTIVE` / `BLOCKED` / `MAINTENANCE`
ในหมายเหตุหรือในรหัสห้อง และรายงานไว้ในหัวข้อ `🔒 ห้องที่ปิดไว้`

เหตุ: ฝั่ง Mango ยังมีแถวของห้องที่ถูกกลืนอยู่ และบางแถวบอกว่า **"ว่าง"** เพราะยอดขาย
ไปอยู่ที่ห้องรวมแล้ว ถ้าปล่อยให้ซิงก์ทับ ห้องที่ขายรวมไปแล้วจะกลับมากดจองได้ = ขายซ้ำ

dry run จริง (2 พ.ย. 2026) จับได้ว่า `907 NO ACTICE` จะถูกเปลี่ยนจาก `Booked` เป็น
`Available` — กันไว้ที่ `planRoomSync()` ไม่ใช่ไล่ใส่รายชื่อห้องในแต่ละรอบ

**จะเปิดห้องกลับมาขาย** ต้องลบคำว่า `NO ACTIVE` ออกจากหมายเหตุก่อน ตั้งใจให้ต้องทำด้วยมือ

### แยกการปิดห้องออกจากการแก้ราคา (`FIELDS=none`)

การปิดช่องขายซ้ำกับการแก้ราคาเป็นเรื่องที่เร่งไม่เท่ากัน — ห้องที่ถูกกลืนแล้วยังกดจองได้
ต้องปิดทันที ส่วนราคาที่ต่างจาก Mango ต้องให้ฝ่ายขายยืนยันก่อน

```bash
# ปิดช่องขายซ้ำก่อน ไม่แตะขนาด/ราคาเลย
FIELDS=none PROJECT="HARMONIA" APPLY=1 CONFIRM="รวมห้องตาม Mango" node scripts/merge-mango-rooms.mjs

# ตรวจราคาเสร็จแล้วค่อยรันอีกรอบแบบเต็ม
PROJECT="HARMONIA" APPLY=1 CONFIRM="รวมห้องตาม Mango" node scripts/merge-mango-rooms.mjs
```

รันซ้ำได้ รอบสองจะเหลือแต่ส่วนที่ยังไม่ได้ทำ

### ที่ยังต้องตามต่อ

- **9 ห้องที่ Booking ว่างแต่ Mango ขายแล้ว** (`928 1106 1107 1626 1627 1727 1922 1924 1926`)
  เสี่ยงขายซ้ำ ต้องเช็กกับฝ่ายขายว่าฝั่งไหนถูก สคริปต์นี้ไม่แตะสถานะ
- **5 ยูนิตที่ Mango บอกว่าว่าง แต่ Booking มีห้องถือการจองอยู่** (`2902-2903`, `3102-3103`,
  `3506-3507`, `4002-4003`, `4701-4702-4703`) เป็นความต่างทิศทางตรงข้ามกับข้อบน
  การรวมห้องไม่เปลี่ยนสถานะ ต้องตัดสินแยกว่าจะให้ฝั่งไหนชนะ
- **`5028`** Mango มี Booking ไม่มี (ห้องเดี่ยว ไม่ใช่ห้องรวม) ต้องตัดสินว่าจะเพิ่มหรือไม่
- แบบห้อง (`Type`) ของยูนิตที่รวมแล้วยังเป็นแบบของห้องเดี่ยว แผนพิมพ์แบบห้องที่ Mango มีไว้ให้ดู
  แต่ไม่แก้ให้ เพราะชื่อแบบห้องผูกกับตาราง `RoomType` ของโครงการ (`Room.type ↔ RoomType.name`)
