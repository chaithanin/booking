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

กดชื่อ template = แทนที่รายการฟังก์ชันปัจจุบัน (ถ้า template มีขอบเขตโครงการติดมาด้วย จะแทนที่ส่วนนั้นด้วย)
จากนั้นปรับเพิ่มลดเองได้ แล้วกด **Save**

### Template ที่สร้างเอง

แท็บ Advanced → **Save current set as template** ตั้งชื่อ + คำอธิบาย และเลือกได้ว่าจะเก็บขอบเขตโครงการ/ตึกไปด้วยหรือไม่
เก็บในตาราง `PermissionTemplate` ใช้ร่วมกันทั้งระบบ ลบได้จากรายการ (ไอคอนถังขยะ)

API: `GET/POST /api/admin/permission-templates`, `DELETE /api/admin/permission-templates/:id` (ต้องมี `admin.permissions`)

## 4. งานที่ทำบ่อย

* **เพิ่มเซลส์ใหม่** — เลือกผู้ใช้ → กด template `Sales` → แท็บ Projects ปิดโครงการที่ไม่เกี่ยวข้อง → Save
* **ให้ทีมใหม่ทั้งทีมมีสิทธิ์เหมือนกัน** — ตั้งค่าคนแรกให้เสร็จ → แท็บ Advanced → เลือกผู้ใช้ในกล่อง Assign to multiple users → Apply
* **ก๊อปสิทธิ์จากคนที่ตั้งไว้แล้ว** — Advanced → Copy from another user → เลือกคน → Copy → Save
* **สำรองก่อนแก้** — Advanced → Export JSON (กู้คืนด้วย Import JSON)
