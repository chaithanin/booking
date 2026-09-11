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
| Price (TC/FQ/TQ) | ✔ | `pricelist.asking_price` (ราคาเดียว) | Mango ไม่มีราคาแยกโควตา → ใช้ราคาเดียวทั้ง 3 ช่อง |
| Status | ✔ | `transaction.book/contract/transfer/cancel_status` | ยูนิตที่ไม่มี transaction = Available; ข้อเสนอการแปลง: cancel→Available, transfer→Booked, contract→Waiting Payment, book→Reserved |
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
