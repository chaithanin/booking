# สิทธิ์ผู้ใช้ (Permission Management)

เมนู **Menu → Permission Management** (ต้องมีฟังก์ชัน `admin.permissions`) ใช้กำหนดว่าผู้ใช้แต่ละคน
เห็นโครงการไหนได้บ้าง และทำอะไรได้บ้าง

สิทธิ์เก็บในตาราง `UserPermission` เป็น 2 ส่วน:

```jsonc
{
  "projects": { "marina": { "enabled": true, "buildings": { "MGB": false } } },
  "functions": { "room.view": true, "quotation.discount": false }
}
```

* **ผู้ใช้ที่เป็น Admin (`User.isAdmin`) ผ่านทุกฟังก์ชันเสมอ** ไม่ต้องตั้งค่า
* โครงการที่ไม่ได้ระบุใน `projects` = เห็นได้ (ค่าเริ่มต้นเปิด) ตึกที่ไม่ได้ระบุ = เห็นได้
* ผู้ใช้ที่ยังไม่เคยตั้งสิทธิ์ = ใช้ฟีเจอร์ทั่วไปได้ แต่ไม่เห็นเมนูหมวด Administration

## 1. แท็บในหน้าจัดการสิทธิ์

| แท็บ | ใช้ทำอะไร |
|---|---|
| **Projects** | เปิด/ปิดโครงการ และเลือกตึกในโครงการนั้น รายการโครงการ/ตึกสร้างจากห้องที่มีจริงในระบบ (ไม่ใช่ค่าคงที่) พร้อมจำนวนยูนิต |
| **Functions** | ติ๊กสิ่งที่ทำได้ แยกเป็นกลุ่ม มีคำอธิบายไทยทุกข้อ และป้าย `UI` / `API` บอกว่าบังคับใช้ที่ไหน มีช่องค้นหาและปุ่ม All/None ต่อกลุ่ม |
| **Buildings** | ตารางรวม โครงการ × ตึก คลิกช่องเพื่อเปิด/ปิดตึก เห็นภาพรวมทั้งระบบในหน้าเดียว |
| **Advanced** | สรุปสิทธิ์ที่มีผลจริง, คัดลอกสิทธิ์จากผู้ใช้คนอื่น, กำหนดชุดเดียวกันให้หลายคน (bulk), บันทึกเป็น template, export/import JSON |

## 2. ฟังก์ชันทั้งหมด

`UI` = ซ่อน/แสดงปุ่มและเมนู · `API` = เซิร์ฟเวอร์ตรวจสิทธิ์ด้วย (ปลอมคำขอไม่ได้)

| กลุ่ม | id | ทำอะไรได้ | บังคับใช้ |
|---|---|---|---|
| General | `inventory.view` | ดูผังห้อง แปลน สถานะ | UI |
| General | `inventory.unit_detail` | เปิดรายละเอียดห้อง | UI |
| General | `inventory.download` / `inventory.print` | ดาวน์โหลด / พิมพ์ matrix | UI |
| General | `customer.view` | เห็นชื่อลูกค้า เบอร์โทร เซลส์ผู้จอง | UI |
| Sales | `reservation.reserve` / `reservation.cancel` | กันห้อง / ยกเลิก | UI |
| Sales | `booking.create` / `booking.confirm` | ทำรายการจอง / ยืนยันขาย | UI |
| Quotation | `quotation.view` / `quotation.create` | ดู / สร้างใบเสนอราคา | UI |
| Quotation | `quotation.discount` | ใส่ส่วนลด (Special Price) — ปิดแล้วช่องส่วนลดจะแก้ไม่ได้ | UI |
| Quotation | `quotation.approve` | อนุมัติ/ปฏิเสธคำขอใบเสนอราคา | UI + API |
| Reports | `report.view` / `report.export` | Manager Dashboard / ส่งออกรายงาน | UI |
| Room Management | `room.view` `room.edit` `room.price_edit` `room.status_edit` `room.delete` | ดู/แก้/แก้ราคา/แก้สถานะ/ลบห้อง | UI + API |
| Room Management | `room.import_export` | นำเข้า Excel/CSV และส่งออก | UI + API |
| Room Management | `room.images` | อัปโหลด/แก้รูปและคำอธิบายห้อง | UI + API |
| Project Management | `project.view` / `project.manage` | ดู / สร้าง-แก้-ลบโครงการ อาคาร ชั้น แปลน | UI + API |
| Administration | `admin.users` | จัดการผู้ใช้และรหัสผ่าน | UI + API |
| Administration | `admin.permissions` | หน้าจัดการสิทธิ์และ templates | UI + API |
| Administration | `admin.agency_permissions` | สิทธิ์เอเจนซี่ | UI + API |
| Administration | `admin.integrations` | Integration API keys | UI + API |

## 3. Templates สำเร็จรูป

| Template | เหมาะกับ | ได้อะไร |
|---|---|---|
| **Read Only** | ผู้บริหาร/ผู้ชม | ดูผังและรายละเอียดห้องอย่างเดียว |
| **Agency** | เอเจนซี่ภายนอก | ดูห้อง ดาวน์โหลด/พิมพ์ ออกใบเสนอราคา (ไม่เห็นข้อมูลลูกค้า ไม่กันห้อง) |
| **Quotation Only** | ทีมที่ออกใบเสนอราคาอย่างเดียว | เหมือน Agency |
| **Sales** | เซลส์ทั่วไป | ดูห้อง กันห้อง/จอง สร้างใบเสนอราคา เห็นข้อมูลลูกค้า (ไม่มีส่วนลด ไม่ยืนยันขาย) |
| **Senior Sales** | เซลส์อาวุโส | Sales + ยืนยันขาย + ส่วนลด + Dashboard |
| **Closer** | ผู้ปิดการขาย | Senior Sales + อนุมัติใบเสนอราคา + แก้สถานะห้องใน Room Management |
| **Sales Admin** | แอดมินฝ่ายขาย | Room Management ครบ (ยกเว้นลบ) + นำเข้า/ส่งออก + แก้รูปห้อง + Dashboard |
| **Marketing** | การตลาด | ดูห้อง ดาวน์โหลด/พิมพ์ แก้รูปและคำอธิบายห้อง |
| **Finance** | บัญชี/การเงิน | ดูห้อง ลูกค้า Dashboard ส่งออกรายงาน |
| **Project Manager** | ผู้ดูแลโครงการ | Project Management + Room Management ครบ ไม่ทำรายการขาย |
| **Manager** | ผู้จัดการ | ทุกอย่างยกเว้นหมวด Administration |
| **Admin** | ผู้ดูแลระบบ | ทุกฟังก์ชัน |
| **Audit** | ผู้ตรวจสอบ (ตรวจข้อมูลหาย/สอบทาน) | เห็นทุกฟังก์ชันและทุกข้อมูล แต่แก้ไข/เพิ่ม/ลบอะไรไม่ได้เลย |

กดชื่อ template = แทนที่รายการฟังก์ชันปัจจุบัน (ถ้า template มีขอบเขตโครงการติดมาด้วย จะแทนที่ส่วนนั้นด้วย)
จากนั้นปรับเพิ่มลดเองได้ แล้วกด **Save**

### โหมดตรวจสอบ (Audit) — ดูอย่างเดียว

ใช้กับคนที่ต้องเข้ามาตรวจสอบข้อมูลในเว็บ ต้องเห็นได้ทุกหน้าทุกเมนู แต่ต้องแตะข้อมูลไม่ได้

* เปิดจากแท็บ **Functions** → สวิตช์ **โหมดตรวจสอบ (Audit)** ที่อยู่เหนือรายการฟังก์ชัน หรือกด template `Audit` (เปิดทุกฟังก์ชัน + ตั้งโหมดนี้ให้เลย)
* เก็บเป็นคีย์ `system.read_only` ใน `UserPermission.functions`
* **บังคับที่เซิร์ฟเวอร์** — `blockReadOnlyWrites` (`server/lib/readOnly.ts`) วางไว้ก่อน router ทุกตัวใน `server/index.ts`
  จึงครอบทุก endpoint รวมถึงอันที่เพิ่มในอนาคต
* ผ่านได้เฉพาะ `GET` / `HEAD` / `OPTIONS` ส่วน `POST` / `PUT` / `PATCH` / `DELETE` ตอบ `403` พร้อม `code: "READ_ONLY_MODE"`
* ข้อยกเว้น: `/api/auth/login`, `/api/auth/logout`, `/api/auth/refresh`, `/api/auth/change-password`
  (เข้าระบบและหมุนรหัสผ่านของตัวเอง ไม่ใช่การแก้ข้อมูลในระบบ)
* **ไม่ยกเว้นให้ Admin** — โหมดนี้เป็นข้อจำกัดที่ตั้งใจเปิดให้บัญชีนั้น ไม่ใช่สิทธิ์ที่สิทธิ์สูงกว่าจะลบล้างได้
* ไม่ได้อยู่ใน `ALL_FUNCTIONS` โดยตั้งใจ template ที่เปิด "ทุกฟังก์ชัน" (เช่น `Admin`) จึงไม่กวาดคีย์นี้ติดไปด้วย
* ฝั่งหน้าจอ: มีแถบสีเหลืองบนสุดบอกว่าอยู่โหมดตรวจสอบ และปิดปุ่มแก้ไขใน Room Management / Project Management /
  หน้ารายละเอียดห้อง เพื่อไม่ให้ผู้ใช้เดินเข้าไปเจอ 403 — เมนูยังเห็นครบเหมือนเดิม

### Template ที่สร้างเอง

แท็บ Advanced → **Save current set as template** ตั้งชื่อ + คำอธิบาย และเลือกได้ว่าจะเก็บขอบเขตโครงการ/ตึกไปด้วยหรือไม่
เก็บในตาราง `PermissionTemplate` ใช้ร่วมกันทั้งระบบ ลบได้จากรายการ (ไอคอนถังขยะ)

API: `GET/POST /api/admin/permission-templates`, `DELETE /api/admin/permission-templates/:id` (ต้องมี `admin.permissions`)

## 4. การบังคับใช้สิทธิ์

คอลัมน์ **UI** / **API** ในหน้าจัดการสิทธิ์บอกว่าฟังก์ชันนั้นถูกบังคับที่ไหน

* **API** = เซิร์ฟเวอร์ปฏิเสธคำขอเอง ปิดสิทธิ์แล้วปิดจริง แม้เรียก API ตรง
* **UI** = ซ่อน/แสดงปุ่มและเมนูเท่านั้น **ไม่ได้กันการเรียก API ตรง**

### สิทธิ์ทำรายการจอง (บังคับที่เซิร์ฟเวอร์แล้ว)

`POST /api/rooms/update` ตรวจสิทธิ์ตามสถานะที่จะเปลี่ยนไป (`STATUS_FUNCTION` ใน `server/routes/rooms.ts`)

| เปลี่ยนไปเป็น | ต้องมีสิทธิ์ |
|---|---|
| Pending / Reserved | `reservation.reserve` |
| Waiting Payment | `booking.create` |
| Booked | `booking.confirm` |
| Available (ยกเลิก) | `reservation.cancel` |

แก้ข้อมูลการจอง (ลูกค้า เบอร์ เซลส์ เอเจนซี่ โควตา การชำระเงิน เลขที่จอง) โดยไม่เปลี่ยนสถานะ ต้องมี `booking.create`
แก้เฉพาะหมายเหตุ ต้องมี `room.edit`

สถานะที่สะกดไม่ตรงถูกปฏิเสธด้วย 400 (เดิมถูกตีความเป็น "Available" ซึ่งล้างข้อมูลลูกค้าทิ้ง)

### ขอบเขตข้อมูลห้อง (บังคับที่เซิร์ฟเวอร์แล้ว)

`GET /api/rooms`, `GET /api/rooms/logs` และ `POST /api/rooms/update` กรองตามสิทธิ์ของผู้เรียกที่เซิร์ฟเวอร์
(`server/lib/roomScope.ts`) เดิมกรองที่หน้าจอเท่านั้น เรียก API ตรงจึงได้ข้อมูลทุกโครงการ

* **สิทธิ์โครงการ/ตึก** — โครงการที่ปิดไว้ไม่เห็น ตึกที่ปิดไว้ไม่เห็น โครงการที่ยังไม่ได้ตั้งค่าเห็นได้ (เหมือนเดิม)
* **เอเจนซี่** — เห็นเฉพาะโครงการที่ได้รับมอบหมาย และถูกกรองตาม `unit_visibility` (โหมด AVAILABLE_ONLY / EXCLUDE_VIP, ตึก ชั้น ประเภทห้อง)
* **`customer.view`** — ไม่มีสิทธิ์นี้ ข้อมูลลูกค้าถูกปิดตั้งแต่ฝั่งเซิร์ฟเวอร์ (ชื่อ เบอร์ เซลส์ เอเจนซี่ เลขที่จอง การชำระเงิน)
  ผู้ใช้ที่ยังไม่เคยตั้งสิทธิ์เลยยังเห็นได้เหมือนเดิม
* **Admin** เห็นทุกอย่างเสมอ
* แก้ห้องนอกขอบเขตของตัวเองไม่ได้ ตอบ `403`

กติกาทั้งหมดลอกมาจาก `filterRoomsByUserPermission` ฝั่ง client และมี test เทียบผลสองฝั่งให้ตรงกัน

### หน้าสาธารณะ

หน้าขายเปิดให้ดูได้โดยไม่ต้องล็อกอิน (ข้อมูลลูกค้าถูกปิดอยู่แล้ว) endpoint ที่หน้านั้นใช้จึงยังเปิดอยู่
`requireFunctionWhenLoggedIn()` คือด่านสำหรับกรณีนี้ — ผู้เยี่ยมชมเรียกได้ แต่ผู้ใช้ที่ล็อกอินต้องมีสิทธิ์
ไม่ใช่ด่านกันคนนอก ถ้าต้องการปิดจากคนนอกด้วยให้เปลี่ยนเป็น `requireFunction()`

### การตั้งสิทธิ์ Admin

ธง `isAdmin` ผ่านทุกด่านสิทธิ์ จึงตั้ง/ถอดได้เฉพาะผู้ที่เป็น Admin อยู่แล้ว
ผู้ที่มี `admin.users` สร้างและแก้ผู้ใช้ได้ แต่ตั้งใครเป็น Admin ไม่ได้

### ด่านกันถอยหลัง

`server/routes/authorization.test.ts` จะแดงถ้ามี endpoint ที่เขียนข้อมูลใหม่ที่ใช้แค่ `requireAuth`
ถ้าตั้งใจตรวจสิทธิ์เองข้างใน handler ให้ขึ้นทะเบียนใน `INNER_CHECK` พร้อมเหตุผล

## 5. งานที่ทำบ่อย

* **เพิ่มเซลส์ใหม่** — เลือกผู้ใช้ → กด template `Sales` → แท็บ Projects ปิดโครงการที่ไม่เกี่ยวข้อง → Save
* **ให้ทีมใหม่ทั้งทีมมีสิทธิ์เหมือนกัน** — ตั้งค่าคนแรกให้เสร็จ → แท็บ Advanced → เลือกผู้ใช้ในกล่อง Assign to multiple users → Apply
* **ก๊อปสิทธิ์จากคนที่ตั้งไว้แล้ว** — Advanced → Copy from another user → เลือกคน → Copy → Save
* **สำรองก่อนแก้** — Advanced → Export JSON (กู้คืนด้วย Import JSON)

## 6. การป้องกันระดับระบบ

ไม่ใช่เรื่องสิทธิ์ผู้ใช้โดยตรง แต่เกี่ยวกับความปลอดภัยของระบบเดียวกัน

* **Security headers** (`server/lib/securityHeaders.ts`) — CSP, HSTS, `X-Frame-Options: DENY`,
  `nosniff`, `Referrer-Policy`, `Permissions-Policy` ตั้ง `CSP=report-only` เพื่อตรวจว่ามีอะไรพัง
  ก่อนบังคับจริง หรือ `CSP=off` เพื่อปิด (CSP ใส่เฉพาะ production เพราะ Vite HMR ใช้ eval)
* **ขนาด body** — `/api/admin/*` และ `/api/room-details/*` รับได้ 25 MB (อัปโหลดรูป/แปลน/นำเข้าห้อง)
  เส้นทางอื่นจำกัด 256 KB
* **Rate limit** — ล็อกอินผิดนับต่อ IP และต่อชื่อผู้ใช้, คำขอแบบอ่านจากผู้ที่ยังไม่ล็อกอินจำกัด
  `PUBLIC_RATE_LIMIT` ครั้ง/นาที/IP, Integration API 600 ครั้ง/นาที/คีย์
* **รหัสผ่าน** — scrypt ต้นทุน `SCRYPT_COST` (ค่าเริ่มต้น 32768) รหัสผ่านเดิมยังใช้ได้และจะถูก
  อัปเกรดให้เองตอนล็อกอินสำเร็จครั้งถัดไป
* **ธง isAdmin อ่านจากฐานข้อมูลเสมอ** ไม่ใช่จาก token ถอดสิทธิ์หรือลบบัญชีแล้วมีผลทันที
  ไม่ต้องรอ token หมดอายุ
* **`TRUST_PROXY_HOPS`** — ยังไม่ได้ตั้ง IP ที่ใช้ทำ rate limit และบันทึกใน audit log
  จึงยังปลอมได้ ดูค่าที่ถูกต้องได้จาก `GET /api/admin/diagnostics/client-ip` บนระบบจริง
