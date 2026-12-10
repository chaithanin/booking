# Marketing Materials Requisition — Phase 1 Technical Audit

วันที่ตรวจ: 10 ธ.ค. 2026 · สถานะ: **รอตรวจและอนุมัติ** — ยังไม่มีการเขียนโค้ด แก้ฐานข้อมูล หรือ deploy ระบบใดทั้งสิ้น

เอกสารนี้คือผลของ Phase 1 ตามโจทย์ "Agency Marketing Materials Requisition & Booking Integration"
และข้อสรุปการทำงาน (อนุมัติ 2 ระดับ · Free/Paid · ใช้ Inventory เดิมของ Agency Care)
ครอบคลุม deliverable ข้อ 1–4 ในระดับร่าง: ผลตรวจทั้งสองระบบ, สถาปัตยกรรมการเชื่อมต่อ, ร่าง API, ร่างการเปลี่ยนฐานข้อมูลและแผน migration

## สารบัญ

1. [สรุป](#1-สรุป)
2. [ขอบเขตและวิธีตรวจ](#2-ขอบเขตและวิธีตรวจ)
3. [ผลตรวจ Booking](#3-ผลตรวจ-booking)
4. [ผลตรวจ Agency Care — แพลตฟอร์ม](#4-ผลตรวจ-agency-care--แพลตฟอร์ม)
5. [ผลตรวจ Agency Care — Inventory ที่มีอยู่](#5-ผลตรวจ-agency-care--inventory-ที่มีอยู่)
6. [การเชื่อมต่อระหว่างสองระบบที่มีอยู่แล้ว](#6-การเชื่อมต่อระหว่างสองระบบที่มีอยู่แล้ว)
7. [เทียบข้อกำหนดกับของที่มีจริง](#7-เทียบข้อกำหนดกับของที่มีจริง)
8. [ข้อเสนอสถาปัตยกรรม](#8-ข้อเสนอสถาปัตยกรรม)
9. [ข้อเสนอการเปลี่ยนฐานข้อมูลและแผน migration](#9-ข้อเสนอการเปลี่ยนฐานข้อมูลและแผน-migration)
10. [ร่าง API](#10-ร่าง-api)
11. [ช่องโหว่และความเสี่ยงที่พบในระบบปัจจุบัน](#11-ช่องโหว่และความเสี่ยงที่พบในระบบปัจจุบัน)
12. [เรื่องที่ต้องตัดสินก่อนเริ่ม](#12-เรื่องที่ต้องตัดสินก่อนเริ่ม)
13. [แผนงาน การทดสอบ และการ deploy](#13-แผนงาน-การทดสอบ-และการ-deploy)
14. [สิ่งที่ยืนยันไม่ได้จากการอ่านโค้ด](#14-สิ่งที่ยืนยันไม่ได้จากการอ่านโค้ด)

---

## 1. สรุป

**ระบบเบิกสื่อการตลาดมีอยู่แล้วประมาณครึ่งหนึ่งใน Agency Care** งานนี้จึงควรเป็นการ "ต่อยอด" ไม่ใช่สร้างใหม่ และ 13 ตารางที่เสนอมาส่วนใหญ่ซ้ำกับของที่มีอยู่

| เรื่อง | สิ่งที่พบ |
|---|---|
| Inventory | มีครบแล้ว: รายการสินค้า, คลังหลายแห่ง, ยอดคงเหลือต่อคลัง, สมุดบัญชีเคลื่อนไหวแบบแก้ย้อนหลังไม่ได้, รับ/จ่าย/โอน/ปรับ/คืน, ล็อกกันเบิกซ้ำ |
| คำขอเบิก | มีแล้ว (`MaterialRequest`): draft → pending → approved → delivered, ปฏิเสธต้องมีเหตุผล, จองสต็อกเมื่ออนุมัติ, ตัดสต็อกเมื่อส่งมอบ, ต้องแนบหลักฐานก่อนส่งมอบ |
| ผู้ขอเบิก | **ปัจจุบันเป็นพนักงานภายในเท่านั้น** — เอเจนซี่ยังล็อกอิน Agency Care ไม่ได้จริง และบัญชีผู้ใช้ไม่มีช่องผูกกับ Agency |
| อนุมัติ | มีขั้นเดียว และผู้จัดการอนุมัติคำขอของตัวเองได้ — ต้องเพิ่มเป็น 2 ระดับและห้ามอนุมัติของตัวเอง |
| ยังไม่มีเลย | Free/Paid, ราคา, การชำระเงิน, จ่ายบางส่วน, เอเจนซี่ยืนยันรับของ, รูปสินค้า, ผูกกับโครงการ, dashboard, Excel export, idempotency key |
| ข้อมูล Agency | **ต้นทางตัวจริงคือ Agency Care ไม่ใช่ Booking** — Booking ไม่มีตาราง Agency มีแต่บัญชีผู้ใช้ที่ติ๊ก Agency และ Booking เองดึงรายชื่อเอเจนซี่จาก Agency Care |
| รหัสร่วม | ไม่มีรหัสร่วมที่เชื่อถือได้สำหรับ Agency, Project และ User ระหว่างสองระบบ — ทุกวันนี้จับคู่ด้วยข้อความ (รหัสหรือชื่อเอเจนซี่, ชื่อโครงการ) |
| การเชื่อมต่อ | มีอยู่แล้ว 3 เส้นทางที่สร้างคนละช่วงเวลา ใช้การยืนยันตัวตนคนละแบบ และมี 1 เส้นทางที่ส่งชื่อ-เบอร์ลูกค้าไป Google Apps Script โดยไม่มีการยืนยันตัวตน |
| ความปลอดภัย | พบช่องโหว่ในระบบปัจจุบันที่ควรแก้ก่อนเปิดให้เอเจนซี่เข้าใช้ (หัวข้อ 11) รวมถึงรหัสผ่านบัญชี super_admin ที่ถูก commit ไว้ในเอกสารของ repo |

**ข้อเสนอหลัก**

1. ใช้ตารางเดิมของ Agency Care ทั้งหมด เพิ่มคอลัมน์แบบ additive และสร้างตารางใหม่เพียง 4 ตาราง (แทน 13)
2. Agency Care เป็นต้นทางของข้อมูล Agency · Booking เป็นต้นทางของบัญชีเอเจนซี่และโครงการที่เอเจนซี่ขายได้ · เชื่อมกันด้วย `Agency.code` และ `Project.code`
3. เพิ่มความสามารถให้เอเจนซี่เข้าใช้เฉพาะส่วนเบิกสื่อ โดยต้อง "ปิดทุกอย่างสำหรับบัญชีภายนอกเป็นค่าเริ่มต้น" ก่อน
4. มี 7 เรื่องที่ต้องให้เจ้าของงานตัดสินก่อนเริ่ม (หัวข้อ 12)

---

## 2. ขอบเขตและวิธีตรวจ

| ระบบ | Repository | สิ่งที่ตรวจ |
|---|---|---|
| Booking | `chaithanin/booking` สาขา `main` (`e2c9855`) | Express 5 + Prisma + PostgreSQL · Cloud Run โครงการ `ctn-booking` (asia-southeast1) |
| Agency Care | `chaithanin/agency-care` สาขา `feat/all-appointments-clean-on-118a2e2` (`2ea2841`) | NestJS 10 + Prisma 5 + PostgreSQL · React 18 + MUI · Cloud Run โครงการ `gtg-crm-499607` (asia-east2) |

- **อ่านโค้ดอย่างเดียว** ไม่ได้รันระบบ ไม่ได้รันชุดทดสอบของ Agency Care ไม่ได้เรียก API จริง และไม่ได้เข้าถึงฐานข้อมูลหรือ Production ของทั้งสองระบบ
- ข้อค้นพบด้านความปลอดภัยมาจากการอ่านโค้ด **ยังไม่ได้ทดลองยืนยันกับระบบจริง**
- ไม่ได้เปิดดูหน้า `https://agency.chaithanin.com/inventory` จริง — ข้อมูลหน้าจอมาจากซอร์สโค้ด

**ข้อควรรู้เรื่องสาขาของ Agency Care:** `main` ค้างอยู่ที่ PR #41 (19 ก.ย. 2026) งานจริงรวมเข้าสาขา
`feat/all-appointments-clean-on-118a2e2` ซึ่ง CI และ PR ทุกใบชี้ไปที่นั่น ล่าสุดคือ PR #530 (10 ธ.ค. 2026)
ประมาณ 490 PR ใน 12 สัปดาห์ และมี 505 สาขาบน remote — งานนี้ต้องแตกสาขาจาก trunk ตัวจริง ไม่ใช่ `main`
และต้อง merge trunk เข้ามาบ่อยเพื่อลดการชนกัน

---

## 3. ผลตรวจ Booking

### 3.1 ผู้ใช้ บทบาท และสิทธิ์

- `User` มีแค่ `id` (คือ username), `name`, `passwordHash`, `isAdmin`, `isAgency` — **ไม่มีอีเมล ไม่มีลำดับชั้น ไม่มีช่องผูกกับองค์กรเอเจนซี่** (`prisma/schema.prisma:13`)
- สิทธิ์รายคน: `UserPermission` (โครงการ/ตึก/ฟังก์ชัน เป็น JSON) และ `PermissionTemplate`
- สิทธิ์เอเจนซี่ต่อโครงการ: `AgencyPermission` (`agencyId` = username ของบัญชีเอเจนซี่, `projectId`, `status`, `unitVisibility`)
- Login: JWT อายุ 7 วัน (`TOKEN_TTL`), รหัสผ่าน scrypt, ธง `isAdmin`/`isAgency` อ่านจากฐานข้อมูลทุกครั้ง ไม่เชื่อค่าใน token (`server/auth.ts`)

### 3.2 Agency

- **ไม่มีตาราง Agency** "เอเจนซี่" คือบัญชีผู้ใช้หนึ่งบัญชีที่ติ๊ก `isAgency`
- ไม่มีแนวคิด Agency Manager และไม่มีสถานะ Agency (มีแต่ `AgencyPermission.status` รายโครงการ)
- ช่อง `Room.agency` และ `Quotation.agency` เป็นข้อความที่เซลส์พิมพ์เอง · `Quotation.agencyId` คือ username ของบัญชีเอเจนซี่ที่ออกใบเสนอราคา
- ช่องค้นหาเอเจนซี่ในหน้าจอง **ดึงทะเบียนจาก Agency Care** (`GET /api/integrations/booking/agencies`) ถ้าตั้งค่าไว้ ไม่งั้นใช้ชื่อที่เคยพิมพ์ในระบบ (`server/lib/agencyCare.ts`, `server/routes/agency.ts:134`)

### 3.3 Project

- ตาราง `Project`: `id` (cuid), `name` (unique), `code` (unique), `type`, `status` — ผูกกับห้องด้วย**ชื่อ** (`Room.project = Project.name`)
- สิทธิ์เอเจนซี่ใช้รหัสโครงการอีกชุดหนึ่ง (คีย์สั้นที่คำนวณจากชื่อ เช่น `loveit`, `marina`) ไม่ใช่ `Project.id` — Booking เองจึงมีรหัสโครงการสองแบบ

### 3.4 Integration API v1 ที่มีอยู่แล้ว

`https://booking.chaithanin.com/api/integration/v1` — อ่านอย่างเดียว (`server/routes/integration.ts`, `docs/integration-api.md`)

| รายการ | รายละเอียด |
|---|---|
| ยืนยันตัวตน | API key `bk_live_…` ส่งเป็น Bearer · เก็บเฉพาะ SHA-256 · เพิกถอนได้จากหน้า Integrations |
| Scope | `read:projects`, `read:units`, `read:units:pii`, `read:events`, `read:agencies`, `read:quotations`, `read:quotations:pii` |
| Rate limit | 600 คำขอ/นาที/คีย์ |
| Endpoint | `/health`, `/me`, `/projects`, `/units`, `/units/{project}/{unit}`, `/events`, `/agencies/sales`, `/quotations` |

**4 endpoint ที่เสนอมายังไม่มี:** `/agencies`, `/agencies/:agencyId`, `/agencies/:agencyId/projects`, `/users/:userId`
และสองตัวแรกทำตามตัวอักษรไม่ได้ เพราะ Booking ไม่มีข้อมูล Agency ให้ส่ง (ดูข้อเสนอในหัวข้อ 10.1)

### 3.5 ขาออกจาก Booking ไป Agency Care

- Webhook `booking.status_changed` ลงคิวถาวร (`WebhookDelivery`) พร้อม retry และลายเซ็น HMAC (`server/lib/webhooks.ts`)
  ทำงานเมื่อตั้ง `AGENCY_CARE_WEBHOOK_URL`/`SECRET` — `cloudbuild.yaml` **ไม่ได้ตั้งค่าสองตัวนี้** ตรงกับที่สั่งพักไว้
- งาน `agency-care-sync` (`scripts/sync-agency-care.mjs`) ล็อกอิน Agency Care ด้วยบัญชี admin/closer แล้ว `PATCH /api/agencies/:id` อัปเดตยอดขาย —
  ชื่องานยังอยู่ใน `_SYNC_JOBS` ของ `cloudbuild.yaml` ทุก deploy จึงอัปเดต image ให้งานนี้ **ยืนยันไม่ได้ว่ามีตารางเวลารันอยู่หรือไม่**

### 3.6 การทดสอบและ deploy

- Vitest ประมาณ 900 ข้อใน 57 ไฟล์ · มี CI (`.github/workflows/ci.yml`) · deploy อัตโนมัติเมื่อ merge เข้า `main` ผ่าน Cloud Build
- Migration ใช้ `prisma migrate` รันเป็นขั้นหนึ่งของ Cloud Build ก่อน deploy

---

## 4. ผลตรวจ Agency Care — แพลตฟอร์ม

### 4.1 Authentication

- Login ด้วยอีเมล + รหัสผ่าน (argon2) · access token 15 นาที, refresh token 7 วัน · ไม่มี MFA ไม่มีการล็อกบัญชี รหัสผ่านขั้นต่ำ 6 ตัว
- Refresh token ไม่มีการเก็บฝั่งเซิร์ฟเวอร์ เพิกถอนไม่ได้ และไม่มี endpoint logout · เว็บเก็บ token ใน `localStorage`
- บัญชีที่ถูกปิดใช้งานยังใช้ต่อได้จนกว่า access token จะหมดอายุ (สูงสุด 15 นาที)
- **ไม่มี SSO เข้า Agency Care** มีแต่ SSO ขาออกไป Booking ที่สร้างไว้ครึ่งเดียว (หัวข้อ 6)

### 4.2 บทบาทและสิทธิ์

- `UserRole`: `manager, super_admin, admin, closer, sales, hr, marketing, staff, read_only, agency_user`
- ตำแหน่งงานแยกจากบทบาท: `EmployeePosition` = `sales, closer, online_sale, agency_support, agency_support_manager, businessman`
- `RolesGuard` เป็น global แต่ **route ที่ไม่มี `@Roles` เปิดให้ทุกบัญชีที่ล็อกอินแล้ว** — จาก 130 controller มี 51 ไฟล์ที่ไม่มี `@Roles` เลย
- ไม่มีระบบ permission กลาง แต่ละโมดูลมีไฟล์กติกาของตัวเอง (`*.rules.ts`)
- **ไม่มี approval engine กลาง** — `ApprovalRule` เป็นตารางที่ไม่มีโค้ดใช้ แต่ละโมดูล (ลา, เบิกค่าใช้จ่าย, PR, โฆษณา, เบิกสื่อ) มี stage ของตัวเอง
  ของที่ใช้ร่วมได้: `approverRankError` (ใครอนุมัติใครได้) และ `LinkedTaskService` (ผูกคำขอกับงานใน Management)

### 4.3 Agency

- `Agency`: `id` (cuid), **`code` (unique)**, `name`, `taxId`, `venioCode`, `status`, `approvalStatus`, ข้อมูลสัญญา, `lineUserId` — ไม่มีรหัสของ Booking หรือ Mango
- คนของเอเจนซี่ (`AgencyStaff`) เป็นข้อมูลติดต่อ ไม่มี login · ผู้ดูแลเอเจนซี่ฝั่งบริษัทอยู่ที่ `AgencyAssignment` (Agency ↔ Employee)
- **เอเจนซี่ล็อกอินไม่ได้จริงในวันนี้:**
  - มีบทบาท `agency_user` และแอดมินกำหนดให้ได้ แต่ `User` **ไม่มี `agencyId`** และไม่มี endpoint ใดสร้างมาเพื่อบทบาทนี้
  - โค้ดเขียนไว้เองว่า "agencies have no app login" (`api/src/line-rich-menu/rich-menu.definitions.ts`, `api/src/notification/agency-line-bot.service.ts`)
  - ช่องทางเดียวของเอเจนซี่คือ LINE OA: ผูกได้ **หนึ่ง LINE ต่อหนึ่งเอเจนซี่** ผ่านรหัส `AG-XXXXXX`
- **การกันบัญชีภายนอกเป็นแบบเลือกใส่ทีละ controller** — `InternalOnlyGuard` อยู่บนประมาณ 10 controller
  คอมเมนต์ในโค้ดบันทึกว่า 91 จาก 96 controller ยังไม่ได้กัน และเจ้าของตัดสินใจเว้นไว้ก่อน (`api/src/common/internal-only.guard.ts`)
- สัญญาณ realtime (`data:changed`) ส่งให้ทุก socket ที่เชื่อมต่อโดยไม่แยกบทบาท (ส่งเฉพาะชื่อ resource ไม่ใช่ตัวข้อมูล)

### 4.4 Project

- `Project`: `id` (cuid), `name`, `nameTh`, `externalId` (รหัสโครงการของ Mango), `source` — **ไม่มี `code` และไม่มีรหัสของ Booking**
- ตารางอื่นอ้างโครงการด้วย**ชื่อเป็นข้อความ** · รหัสสั้นของ Booking ถูกเขียนตายเป็น regex (`loveit, lumina, marina, olympus, harmonia, cgt`)
- ไม่มีการซิงก์โครงการจาก Booking

### 4.5 Notification

| ชั้น | ทำอะไร | ข้อจำกัด |
|---|---|---|
| `NotificationService.createInAppFor` | กระดิ่งในแอป + toast + web push | ส่งถึง `User.id` |
| `MessagingService` | LINE / Telegram / WhatsApp / WeCom | ส่งผ่าน `Employee` — บัญชีที่ไม่มี Employee (เช่น agency_user) รับได้แค่ในแอปและอีเมล |
| `notification-outbox` | เลือกช่องทางตามผู้ใช้/บทบาท/เหตุการณ์ และกันส่งซ้ำ | **ไม่ retry** — ส่งพลาดแล้วจบ |
| Email | มีโค้ด (nodemailer/SMTP) | **ไม่พบการตั้งค่า SMTP ใน `deploy.ps1`** และสวิตช์ช่องทางอีเมลปิดเป็นค่าเริ่มต้น |
| ถึงเอเจนซี่ | LINE ไปที่ `Agency.lineUserId` (คนเดียว) และอีเมล `Agency.email` | — |

### 4.6 ไฟล์แนบ, Audit, Export

- ไฟล์แนบกลาง (`Attachment`): เก็บใน GCS bucket ส่วนตัว ดาวน์โหลดผ่าน API ที่ตรวจสิทธิ์กับระเบียนแม่ทุกครั้ง · จำกัด 20 MB/ไฟล์ 20 ไฟล์/ระเบียน ·
  **ไม่มี allowlist ชนิดไฟล์ ไม่ตรวจเนื้อไฟล์ ไม่สแกนไวรัส** และเสิร์ฟกลับแบบ `inline`
- Audit: `AuditService.log` ใช้อยู่ประมาณ 373 จุด ปิดบังข้อมูลติดต่อ · เขียนแบบ fire-and-forget **นอก transaction ของงานหลัก** และกลืน error · ไม่มี API แก้ไข
- Export: ฝั่งเซิร์ฟเวอร์มี `exceljs` ใช้อยู่แล้ว 4 โมดูล · ฝั่งเว็บส่วนใหญ่เป็น CSV ที่สร้างในเบราว์เซอร์ และ**ไม่ได้กัน formula injection**

### 4.7 กระบวนการทำงาน

| เรื่อง | สิ่งที่พบ |
|---|---|
| ทดสอบ | Jest 570 ไฟล์ ทั้งหมดเป็น unit test หรือทดสอบจากการอ่านซอร์ส — **ไม่มีเทสที่ต่อฐานข้อมูลจริง ไม่มีเทสระดับ HTTP** เว็บไม่มีตัวรันเทส |
| CI | typecheck api+web, jest, build web บน PR ทุกใบที่เข้า trunk · ไม่มี lint ไม่มี deploy |
| Migration | **ไม่ใช้ `prisma migrate`** — เป็น SQL แบบ idempotent ใน `PrismaService.applyPendingMigrations()` (ไฟล์ 6,177 บรรทัด) รันทุกครั้งที่บูต หรือรันครั้งเดียวผ่าน job `agency-care-migrate` · คำสั่งส่วนใหญ่กลืน error · **ไม่มี down-migration** |
| Deploy | สคริปต์ PowerShell รันจากเครื่องคน (`deploy.ps1`) deploy แบบ canary ไม่รับ traffic แล้วคนย้าย traffic เอง |
| Rollback | `rollback.ps1` ย้อน revision ได้ แต่เขียนไว้ชัดว่า "ไม่ย้อนการเปลี่ยนฐานข้อมูล" |
| Staging | มีสคริปต์สร้าง (`staging/create-staging.ps1`): service `agency-care-staging` ฐานข้อมูลแยกบน Cloud SQL ตัวเดียวกัน เริ่มจากฐานว่าง — ยืนยันไม่ได้ว่าสร้างไว้แล้วหรือยัง |
| ข้อจำกัด runtime | ต้องรัน instance เดียว (cron ในตัว + socket.io ไม่มี Redis) · connection pool ของฐานข้อมูลดูเหมือนเหลือ 1 ต่อ instance (`startup.sh`) |

---

## 5. ผลตรวจ Agency Care — Inventory ที่มีอยู่

### 5.1 ตารางข้อมูล

| ตาราง | หน้าที่ | ข้อสังเกต |
|---|---|---|
| `posm_items` (`PosmItem`) | รายการสื่อ: `code` (unique), `name`, `category`, `unit`, `stockQty`, `reorderPoint`, `isActive` | ไม่มีรูป ไม่มีราคา · `stockQty` เป็นยอดรวมที่คัดลอกจากยอดต่อคลัง · `category` เป็นข้อความ 4 ค่า (display/printed/gift/general) |
| `stock_locations` (`StockLocation`) | คลัง/โชว์รูม/สำนักงานขาย | `project` เป็นข้อความพิมพ์เอง ไม่ผูกตาราง Project |
| `stock_balances` (`StockBalance`) | ยอดคงเหลือต่อ (สินค้า, คลัง) — unique | ไม่มี foreign key และไม่มี CHECK กันติดลบ (กันในโค้ด) |
| `stock_transactions` (`StockTransaction`) | สมุดเคลื่อนไหว: receive / issue / transfer / adjustment / distribution / return พร้อม `balanceAfter`, `refType`, `refId` | เพิ่มได้อย่างเดียว ไม่มี endpoint แก้หรือลบ |
| `material_requests` (`MaterialRequest`) | คำขอเบิก: `requestNo` (MR-YYYYMMDD-NN), `agencyId`, `purpose`, `neededBy`, `deliverTo`, `stage`, `rejectReason` | **รายการสินค้าเป็น JSON ในคอลัมน์เดียว** ไม่มีตารางลูก · ประวัติอนุมัติเป็น JSON · ไม่มีโครงการ |
| `stock_distributions` + `_files` | บันทึกการส่งมอบให้เอเจนซี่พร้อมไฟล์หลักฐาน | หนึ่งแถวต่อหนึ่งสินค้า · ผูกกับคำขอด้วยข้อความในหมายเหตุเท่านั้น |
| `posm_transactions` | ของที่แจกระหว่างเข้าเยี่ยมเอเจนซี่ | เป็นอีกแหล่งหนึ่งของ "ของที่ให้เอเจนซี่" |
| `purchase_requests` + `pr_items` | ใบขอซื้อ — รับของเข้าคลังเมื่อสถานะเป็น received | — |

สต็อกเป็น**ยอดต่อคลัง** ไม่มียอดแยกตามโครงการ และ**ไม่มีคอลัมน์ยอดจอง** — ยอดจองคำนวณสดจากผลรวมของคำขอที่อยู่ในสถานะ approved

### 5.2 ขั้นตอนคำขอเบิกปัจจุบัน

```
draft → pending → approved → delivered
          ↓          ↓
       rejected   cancelled        (rejected แก้แล้วส่งใหม่ได้)
```

- สร้าง: พนักงานภายในคนใดก็ได้ — controller กัน `agency_user` ไว้ทั้งตัว
- อนุมัติ: บทบาท manager / super_admin / admin **ขั้นเดียว** · ระบบปฏิเสธถ้าสต็อกว่างไม่พอ · **ไม่ห้ามอนุมัติคำขอของตัวเอง**
- ปฏิเสธ: ต้องมีเหตุผล (บังคับที่เซิร์ฟเวอร์)
- ส่งมอบ: ผู้จัดการหรือตำแหน่ง agency_support · ต้องแนบไฟล์หลังเวลาอนุมัติอย่างน้อยหนึ่งไฟล์ · ทุกรายการต้องมีของพอ**ที่คลังเดียว** · ตัดสต็อกใน transaction เดียว
- ยกเลิก: ผู้ขอยกเลิกได้ก่อนอนุมัติ ผู้จัดการยกเลิกได้จนถึงก่อนส่งมอบ — ยกเลิกแล้วยอดจองคืนเองเพราะคำนวณสด
- ไม่มี: จ่ายบางส่วน, แยกจ่ายหลายคลัง, เอเจนซี่ยืนยันรับของ (`delivered` คือสถานะสุดท้าย, ผู้รับเป็นชื่อที่พิมพ์เอง)
- แต่ละคำขอเปิดงานใน Management ที่เดินตามสถานะ และแจ้งเตือนในแอป (ไม่มี LINE/อีเมล)

### 5.3 การกันเบิกซ้ำและเบิกเกิน

- ทุกการเคลื่อนไหวผ่านจุดเดียว (`InventoryService.postWithin`) ใน transaction: ล็อกแถวยอดคงเหลือด้วย `SELECT … FOR UPDATE` อ่านยอดใหม่ใต้ล็อก ปฏิเสธถ้าผลติดลบ
- การอนุมัติและการจ่ายของทุกครั้งใช้ advisory lock ตัวเดียวกัน (`pg_advisory_xact_lock`) — อนุมัติสองใบแย่งของชิ้นสุดท้ายไม่ได้
- เปลี่ยนสถานะด้วยเงื่อนไข "ต้องเป็นสถานะเดิม" — กดส่งมอบซ้ำได้ 409 ไม่ตัดสต็อกสองรอบ
- **จุดอ่อน:**
  - ไม่มี idempotency key — ยิง `POST /inventory/transactions` หรือ `POST /distributions` ซ้ำจะได้รายการที่สอง
  - การปรับยอดลง, การโอนไปคลังที่ปิด และการปิดคลัง ไม่ได้ตรวจกับยอดที่จองไว้ — คำขอที่อนุมัติแล้วอาจส่งมอบไม่ได้
  - ยอดจองคิดรวมทั้งบริษัท แต่ส่งมอบต้องมีของครบที่คลังเดียว — อาจต้องโอนของก่อน
  - ไม่ตรวจว่ารหัสสินค้าหรือรหัสคลังมีอยู่จริงก่อนลงรายการ
  - โอนสวนทางกันพร้อมกันสองรายการอาจ deadlock (ไม่ได้ดักไว้)

### 5.4 หน้าจอและรายงาน

- `/inventory` ชื่อเมนู "Marketing Materials" มี 4 แท็บ: Stock, Movements, Locations, Distribution — สร้าง/แก้รายการสินค้าต้องไปหน้า `/posm` ซึ่งไม่อยู่ในเมนู
- คำขอเบิกอยู่ในหน้า "Agency Requests" (แท็บ Marketing Materials) ร่วมกับคำขอโฆษณา
- **ไม่มี dashboard ไม่มีกราฟ ไม่มี Excel export ของ inventory** · รายงานแจกสื่อตามเอเจนซี่ในหน้า `/posm` อ่านจากการแจกระหว่างเข้าเยี่ยมเท่านั้น
  **ไม่รวมการส่งมอบจากคำขอเบิกและการแจกตรง** — ตัวเลขรายงานจึงไม่ครบ

### 5.5 เทส

มี unit test ครอบกติกาคำขอเบิก, การจอง, การส่งมอบ, สมุดสต็อก และการแจก โดยใช้ฐานข้อมูลจำลองในหน่วยความจำ —
การล็อกแถวและ advisory lock ถูกตรวจแค่ว่า "มีการส่งคำสั่ง SQL" **ไม่เคยถูกทดสอบกับ PostgreSQL จริง**

### 5.6 สาขา `feat/ac02-marketing-materials`

งานของสาขานี้ (14 ต.ค. 2026) **รวมอยู่ใน trunk แล้ว** และ trunk ไปไกลกว่า — เป็น snapshot เก่า ไม่ต้องและไม่ควร merge

---

## 6. การเชื่อมต่อระหว่างสองระบบที่มีอยู่แล้ว

| | A. โมดูล CTN | B. โมดูล Booking integration | C. ปุ่มส่งดีล | D. งานซิงก์ยอดขาย |
|---|---|---|---|---|
| อยู่ที่ | Agency Care `api/src/integration` | Agency Care `api/src/integrations/booking` + Booking `server/lib/webhooks.ts` | Agency Care `api/src/deals` | Booking `scripts/sync-agency-care.mjs` |
| ทิศทาง | Agency Care → "CTN": เหตุการณ์ agency.created/updated/suspended · CTN → Agency Care: booking.created · SSO ขาออก | Booking → Agency Care: webhook เปลี่ยนสถานะห้อง · Booking ดึงทะเบียนเอเจนซี่ · Agency Care อ่าน quotations/units/events | Agency Care → Google Apps Script | Booking → Agency Care: `PATCH /api/agencies/:id` |
| ยืนยันตัวตน | HMAC secret ร่วม · RS256 สำหรับ SSO | HMAC secret ร่วม (ใช้เป็น bearer ด้วย) · API key `bk_live_…` | **ไม่มี** | ล็อกอินด้วยบัญชี admin/closer |
| Retry / กันซ้ำ | outbox + backoff + dead letter · inbox unique | รหัสเหตุการณ์เป็น primary key · ผู้ส่ง retry | ไม่มี | เขียนเฉพาะเมื่อค่าเปลี่ยน |
| สถานะ | secret บังคับตอน deploy — ทำงานอยู่ตามที่เขียนใน repo | ฝั่ง Booking ไม่ได้ตั้งค่า webhook (พักไว้) · การอ่านด้วย API key ทำงานถ้ามี secret | ปุ่มใช้งานได้ | ยืนยันไม่ได้ |

**ข้อสังเกต**

- **เส้นทาง A ชี้ไปที่บริการที่โค้ด Booking ปัจจุบันไม่มีตัวรับ** — `deploy.ps1` ตั้ง `CTN_WEBHOOK_URL` เป็น `…/api/v1/webhooks/agency-care`
  บน Cloud Run ชื่อ `ctn-booking-…` แต่ repo Booking ไม่มี route นี้ ไม่มีตัวรับ SSO และไม่มีช่อง `agencyCareAgencyId`
  น่าจะเป็นของ Booking รุ่นก่อน — ถ้าบริการนั้นไม่อยู่แล้ว เหตุการณ์จะค้างเป็น dead letter ดูได้ที่หน้า CTN Delivery ของ Agency Care
- **มีสองทางที่อัปเดต `Agency.totalUnitsSold`** (A และ B) และทาง D เขียนทับค่าเดียวกันอีกทาง — ถ้าเปิดพร้อมกันตัวเลขจะเพี้ยน
- **เส้นทาง C ส่งชื่อและเบอร์ลูกค้าไป Google Apps Script โดยไม่มีการยืนยันตัวตน** URL เขียนตายอยู่ในโค้ด (`api/src/deals/deals.service.ts`) — เป็นประเด็น PDPA
- **Endpoint ทะเบียนเอเจนซี่ส่งเบอร์โทรออกไปด้วย** ทั้งที่คอมเมนต์ระบุว่าไม่มีข้อมูลส่วนบุคคล

**การจับคู่ตัวตนข้ามระบบในวันนี้**

| ข้อมูล | วิธีจับคู่ |
|---|---|
| Agency | `Agency.code` ตรงตัว (เส้นทาง A) · รหัสหรือชื่อแบบไม่สนตัวพิมพ์ (B, D) |
| Project | ชื่อเป็นข้อความเท่านั้น |
| User | ไม่มีการจับคู่ — ชื่อเซลส์จาก Booking ถูกเก็บเป็นข้อความ |

---

## 7. เทียบข้อกำหนดกับของที่มีจริง

### 7.1 ตารางที่เสนอ 13 ตาราง

| ที่เสนอ | ของที่มีอยู่ | ข้อเสนอ |
|---|---|---|
| `marketing_materials` | `posm_items` | **ใช้ของเดิม** เพิ่มคอลัมน์รูป ราคา และธงเปิดให้เอเจนซี่เห็น |
| `material_categories` | `posm_items.category` (ข้อความ) | **ใช้ของเดิม** — สร้างตารางเมื่อจำเป็นต้องให้ผู้ใช้จัดการหมวดเอง (ข้อ 12 เรื่องที่ 7) |
| `material_warehouses` | `stock_locations` | **ใช้ของเดิม** เพิ่มคอลัมน์ผูกโครงการ |
| `material_stock_balances` | `stock_balances` | **ใช้ของเดิม** |
| `material_stock_transactions` | `stock_transactions` | **ใช้ของเดิม** |
| `material_requisitions` | `material_requests` | **ใช้ของเดิม** เพิ่มคอลัมน์ |
| `material_requisition_items` | JSON ใน `material_requests.items` | **ตารางใหม่** `material_request_items` — จำเป็นสำหรับราคา snapshot, จำนวนอนุมัติ และจำนวนที่จ่ายจริงรายบรรทัด |
| `material_approvals` | JSON ใน `material_requests.approvals` | **ตารางใหม่** `material_request_approvals` — เพิ่มได้อย่างเดียว |
| `material_stock_reservations` | คำนวณสดจากคำขอที่อนุมัติแล้ว | **ไม่สร้างตาราง** — คำนวณจาก `approved_qty − issued_qty` ของรายการในคำขอ ใช้ล็อกชุดเดิม ไม่มีสองแหล่งความจริง |
| `material_payments` | ไม่มี | **ตารางใหม่** `material_request_payments` |
| `material_distributions` | `stock_distributions` + `_files` | **ใช้ของเดิม** เพิ่มคอลัมน์ผูกคำขอและการยืนยันรับ |
| `material_audit_logs` | `AuditLog` + ตารางอนุมัติ + สมุดสต็อก | **ไม่สร้าง** — ใช้ audit กลาง และย้ายการเขียนเข้า transaction เดียวกับงานหลัก |
| `booking_sync_logs` | `booking_events`, `ctn_inbox`, `ctn_outbox` | **ตารางใหม่** `booking_sync_runs` สำหรับการซิงก์โครงการและบัญชีเอเจนซี่ |

รวม: **ตารางใหม่ 4 ตาราง** และคอลัมน์เพิ่มใน 5 ตารางเดิม

### 7.2 ความสามารถ

| ข้อกำหนด | สถานะ | หมายเหตุ |
|---|---|---|
| Catalog พร้อมรูป, SKU, หมวด, คงเหลือ, คลัง | มีบางส่วน | ขาดรูป และหน้า catalog สำหรับเอเจนซี่ |
| เลือกสินค้า ใส่จำนวน วัตถุประสงค์ วันที่ต้องการ หมายเหตุ ไฟล์แนบ | มีแล้ว | — |
| เลือกโครงการ | ยังไม่มี | ต้องเพิ่มคอลัมน์และการซิงก์โครงการ |
| รับเอง / จัดส่ง + ที่อยู่ | มีบางส่วน | มี `deliverTo` เป็นข้อความ ไม่มีตัวเลือกวิธีรับ |
| My Requisitions | มีบางส่วน | มีสำหรับพนักงาน (scope=mine) ไม่มีสำหรับเอเจนซี่ |
| เอเจนซี่เห็นเฉพาะของตัวเอง | ยังไม่มี | บัญชีไม่มีช่องผูก Agency |
| อนุมัติ 2 ระดับ | ยังไม่มี | มีขั้นเดียว |
| ห้ามอนุมัติของตัวเอง | ยังไม่มี | — |
| ปฏิเสธต้องมีเหตุผล | มีแล้ว | — |
| อนุมัติแล้วจองสต็อก, ห้ามอนุมัติเกินสต็อก | มีแล้ว | — |
| ตัดสต็อกเมื่อจ่ายจริง | มีแล้ว | — |
| Preparing / Ready / Issued / Received / Completed | ยังไม่มี | มีแค่ approved → delivered |
| จ่ายบางส่วน | ยังไม่มี | — |
| ยกเลิกแล้วคืนยอดจอง | มีแล้ว | — |
| หลักฐานการส่งมอบ | มีแล้ว | — |
| ผู้รับยืนยันรับของ | ยังไม่มี | — |
| Free / Paid, ราคา snapshot, การชำระเงิน | ยังไม่มี | — |
| รับ / จ่าย / โอน / ปรับ / คืน | มีแล้ว | — |
| ยอดแยกตามคลัง | มีแล้ว | — |
| ยอดแยกตามโครงการ | ยังไม่มี | มีแค่ข้อความ `project` บนคลัง (ข้อ 12 เรื่องที่ 6) |
| Dashboard, รายงาน, Excel export | ยังไม่มี | มี `exceljs` ให้ใช้ |
| แจ้งเตือนในแอป | มีแล้ว | — |
| แจ้งเตือน LINE / อีเมล | มีบางส่วน | LINE ถึงพนักงานได้ · ถึงเอเจนซี่ได้คนเดียวต่อเอเจนซี่ · อีเมลยังไม่ได้ตั้งค่า |
| Idempotency key | ยังไม่มี | — |
| API versioning | ยังไม่มี | API ของ Agency Care ไม่มีเลขเวอร์ชันทั้งระบบ |
| แยก Dev / Staging / Production | มีบางส่วน | มีสคริปต์สร้าง staging |

### 7.3 สถานะ

| สถานะที่ต้องการ | ปัจจุบัน | ข้อเสนอ |
|---|---|---|
| Draft | `draft` | คงไว้ |
| Pending Agency Approval | `pending` | เพิ่ม `pending_l1` |
| Pending Marketing Approval | — | เพิ่ม `pending_l2` |
| Approved | `approved` | คงไว้ |
| Preparing | — | เพิ่ม `preparing` |
| Ready for Collection / Delivery | — | เพิ่ม `ready` |
| Issued | `delivered` | เพิ่ม `partially_issued` และ `issued` |
| Received / Completed | — | เพิ่ม `completed` (เอเจนซี่ยืนยันรับครบ) |
| Rejected / Cancelled | มีแล้ว | คงไว้ |

คำขอเดิมที่ค้างอยู่ในระบบใช้ขั้นตอนเดิมต่อไปจนจบ โดยแยกด้วยคอลัมน์ `flow_version` (1 = ขั้นเดียวแบบเดิม, 2 = สองระดับ)

---

## 8. ข้อเสนอสถาปัตยกรรม

```mermaid
flowchart LR
  subgraph BK["Booking (ctn-booking)"]
    BU["บัญชีเอเจนซี่<br/>User.isAgency + agencyCode (ใหม่)"]
    BP["Project (id, name, code)<br/>AgencyPermission"]
    BI["Integration API v1<br/>API key + scope"]
    BS["ออกบัตรผ่าน SSO<br/>(ใหม่ ถ้าเลือกทาง B)"]
  end
  subgraph AC["Agency Care (gtg-crm)"]
    AG["Agency (code) — ต้นทาง"]
    SY["Booking sync (ใหม่)<br/>projects + agency users<br/>booking_sync_runs"]
    PT["Agency Portal API (ใหม่)<br/>/api/agency-portal/v1/*<br/>เฉพาะ agency_user ของ Agency ตัวเอง"]
    MR["Material Requests (เดิม + ต่อยอด)<br/>อนุมัติ 2 ระดับ · Free/Paid"]
    INV["Inventory เดิม<br/>balances · ledger · locations"]
    NT["Notification เดิม<br/>in-app · LINE · email"]
  end
  BI -- "GET /projects, /agency-users<br/>(Agency Care เป็นฝ่ายดึง)" --> SY
  AG -- "GET /integrations/booking/agencies<br/>(มีอยู่แล้ว)" --> BU
  BS -. "บัตรผ่านอายุสั้น ลงลายเซ็น" .-> PT
  SY --> PT
  PT --> MR --> INV
  MR --> NT
```

**หลักการ**

1. **ต้นทางของข้อมูล** — Agency: Agency Care · บัญชีเอเจนซี่และสิทธิ์ต่อโครงการ: Booking · โครงการ: Booking · สินค้า สต็อก และคำขอ: Agency Care
2. **รหัสร่วม** — เอเจนซี่ใช้ `Agency.code` · โครงการใช้ `Project.code` ของ Booking เก็บไว้ในคอลัมน์ใหม่ของ Agency Care · ผู้ใช้ใช้ username ของ Booking เก็บไว้ในคอลัมน์ใหม่ของ `users`
3. **ทิศทางเดียว** — Agency Care เป็นฝ่ายดึงจาก Booking ด้วย API key ที่มีอยู่แล้ว ไม่เปิด endpoint ใหม่ฝั่ง Agency Care ให้ Booking เขียนเข้ามา
4. **ไม่สร้างข้อมูลซ้ำ** — ซิงก์แบบ upsert ด้วยรหัสร่วม · รายการที่จับคู่ไม่ได้เข้าคิวให้คนตัดสิน ไม่สร้าง Agency ใหม่เองโดยอัตโนมัติ
5. **ปิดเป็นค่าเริ่มต้นสำหรับบัญชีภายนอก** — ก่อนเปิดให้เอเจนซี่ล็อกอิน ต้องมี guard กลางที่ปฏิเสธ `agency_user` ทุก route ยกเว้นที่ประกาศอนุญาตไว้ (auth และ agency-portal) และไม่ส่งสัญญาณ realtime รวมให้บัญชีภายนอก
6. **Agency ID มาจากบัญชีที่ล็อกอิน** — endpoint ของ portal ไม่รับ `agencyId` จาก client เลย
7. **ราคาและยอดรวมคำนวณที่เซิร์ฟเวอร์** จากราคาในฐานข้อมูล แล้วบันทึกเป็น snapshot ตอนส่งคำขอ

**ทางเลือกเรื่องเอเจนซี่เข้าใช้ทางไหน** (ต้องตัดสิน — ข้อ 12 เรื่องที่ 2)

| | ทาง A: หน้าจอเอเจนซี่อยู่ใน Booking | ทาง B: เอเจนซี่เข้า Agency Care (แนะนำ) |
|---|---|---|
| วิธี | เอเจนซี่ใช้ Booking ที่ล็อกอินอยู่แล้ว · เซิร์ฟเวอร์ Booking เรียก Agency Care แบบ server-to-server | เอเจนซี่กดจาก Booking แล้วเข้า Agency Care ด้วยบัตรผ่านอายุสั้น ได้ JWT ของ Agency Care บทบาท `agency_user` |
| ข้อดี | Agency Care ไม่มีบัญชีภายนอกเลย ความเสี่ยงต่ำสุด | โค้ดอยู่ระบบเดียว ตรงกับข้อกำหนด "ใช้ JWT เดิมของ Agency Care" และ "หน้าจออยู่ใน Agency Care" |
| ข้อเสีย | ต้องทำหน้าจอและ API สองระบบ งานมากกว่า ขัดกับข้อกำหนดเรื่องหน้าจอ | ต้องทำ guard ปิดเป็นค่าเริ่มต้นให้เสร็จและทดสอบก่อน |

---

## 9. ข้อเสนอการเปลี่ยนฐานข้อมูลและแผน migration

ทุกรายการเป็นแบบ **additive**: เพิ่มตารางและคอลัมน์ที่มีค่าเริ่มต้น ไม่ลบ ไม่เปลี่ยนชนิด ไม่แก้ข้อมูลเดิม

### 9.1 Agency Care — คอลัมน์เพิ่ม

| ตาราง | คอลัมน์ใหม่ | เหตุผล |
|---|---|---|
| `users` | `agency_id` (nullable), `booking_user_id` (nullable, unique) | ผูกบัญชีเอเจนซี่กับ Agency และกับบัญชี Booking |
| `projects` | `booking_code` (nullable, unique) | รหัสร่วมกับ `Project.code` ของ Booking |
| `posm_items` | `image_path`, `unit_price` (ทศนิยม), `vat_rate`, `agency_visible` (ค่าเริ่มต้น false), `max_per_request` | Catalog, Paid, ควบคุมสิ่งที่เอเจนซี่เห็น |
| `stock_locations` | `project_id` (nullable) | ผูกคลังกับโครงการจริง (คงคอลัมน์ข้อความเดิมไว้) |
| `material_requests` | `flow_version` (ค่าเริ่มต้น 1), `request_type` (FREE/PAID), `project_id`, `fulfilment_method` (PICKUP/DELIVERY), `delivery_address`, `requester_agency_user_id`, `idempotency_key` (unique เมื่อไม่ว่าง), `subtotal`, `discount`, `vat`, `grand_total`, `currency`, `payment_status`, `received_at`, `received_by_user_id`, `completed_at` | สองระดับ, Free/Paid, โครงการ, กันส่งซ้ำ, ยืนยันรับ |
| `stock_distributions` | `request_id`, `request_item_id` (nullable) | ผูกการส่งมอบกับคำขอด้วยรหัส แทนข้อความในหมายเหตุ |

### 9.2 Agency Care — ตารางใหม่

| ตาราง | คอลัมน์หลัก |
|---|---|
| `material_request_items` | `request_id`, `item_id`, `code`/`name`/`unit` (snapshot), `requested_qty`, `approved_qty`, `issued_qty`, `unit_price` (snapshot), `line_total` |
| `material_request_approvals` | `request_id`, `level` (1/2), `action` (approve/reject), `by_user_id`, `by_name`, `note`, `created_at` — เพิ่มได้อย่างเดียว |
| `material_request_payments` | `request_id`, `amount`, `method`, `reference`, `paid_at`, `status` (recorded/refunded), `evidence_attachment_id`, `recorded_by_id`, `created_at` — เพิ่มได้อย่างเดียว การคืนเงินเป็นแถวใหม่ |
| `booking_sync_runs` | `kind` (projects/agency_users), `started_at`, `finished_at`, `status`, `fetched`, `created`, `updated`, `unmatched`, `error` |

ข้อจำกัดในฐานข้อมูลที่ควรเพิ่มพร้อมกัน: `CHECK (qty >= 0)` บน `stock_balances` และ `CHECK (issued_qty <= approved_qty)` บนรายการคำขอ —
ต้องตรวจข้อมูลจริงก่อนว่าไม่มีแถวที่ผิดเงื่อนไข

### 9.3 Booking — การเปลี่ยน

| ตาราง | คอลัมน์ใหม่ | เหตุผล |
|---|---|---|
| `User` | `agencyCode` (nullable) | ผูกบัญชีเอเจนซี่กับ `Agency.code` ของ Agency Care — แอดมินเลือกจากทะเบียนที่ดึงมาอยู่แล้ว |

### 9.4 ขั้นตอน migration

1. **สำรองฐานข้อมูล** Agency Care (Cloud SQL backup แบบสั่งเอง) ก่อนทุกครั้งที่ deploy การเปลี่ยน schema
2. เขียน SQL แบบ idempotent ตามแบบของโครงการ (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`) ใน `PrismaService` และเพิ่ม field ใน `schema.prisma` คู่กัน
   **ไม่กลืน error** ของขั้นตอนใหม่ — ถ้าล้มต้องเห็นใน log
3. ย้ายข้อมูล: คัดลอกรายการจาก JSON `items` ของคำขอเดิมเป็นแถวใน `material_request_items` — **คง JSON เดิมไว้** ไม่ลบ ไม่แก้
4. ทดสอบบน staging ที่ restore จากสำเนา Production (ปิดบังข้อมูลส่วนบุคคล) ก่อน
5. Deploy แบบ canary ไม่รับ traffic ตามขั้นตอนเดิมของ `deploy.ps1` → ตรวจ → ย้าย traffic

### 9.5 Rollback

- **โค้ด:** ย้อน revision ด้วย `rollback.ps1` — ทำได้ทันทีเพราะ schema ใหม่เป็น additive โค้ดรุ่นเก่าไม่รู้จักคอลัมน์ใหม่และทำงานต่อได้
- **ฟีเจอร์:** ทุกส่วนใหม่อยู่หลัง feature flag (ตัวแปรสภาพแวดล้อม) ปิดได้โดยไม่ต้อง deploy ใหม่
- **ฐานข้อมูล:** เตรียมสคริปต์ down แยกไฟล์ (drop ตารางใหม่ 4 ตาราง และ drop คอลัมน์ใหม่) ใช้เมื่อจำเป็นเท่านั้นและต้องอนุมัติ — ปกติไม่ต้องรัน
- **ข้อมูล:** คำขอแบบใหม่ที่สร้างไปแล้วจะไม่แสดงในโค้ดรุ่นเก่า ต้องตัดสินใจก่อน rollback ว่าจะจัดการอย่างไร

---

## 10. ร่าง API

ทั้งหมดเป็น**ข้อเสนอ** ยังไม่มีอยู่จริง เว้นแต่ระบุว่า "มีอยู่แล้ว"

### 10.1 Booking — Integration API v1 (เพิ่ม)

Booking ไม่มีข้อมูล Agency จึงเสนอปรับจาก 4 endpoint ที่ขอมา ดังนี้

| ที่ขอมา | ข้อเสนอ | เหตุผล |
|---|---|---|
| `GET /agencies`, `GET /agencies/:agencyId` | ไม่ทำฝั่ง Booking | ทะเบียน Agency อยู่ที่ Agency Care อยู่แล้ว |
| `GET /agencies/:agencyId/projects` | `GET /agency-users/:userId/projects` | สิทธิ์ต่อโครงการผูกกับบัญชีเอเจนซี่ |
| `GET /users/:userId` | `GET /agency-users`, `GET /agency-users/:userId` | ส่งเฉพาะบัญชีที่ติ๊ก Agency ไม่เปิดบัญชีพนักงาน |
| — | `GET /projects` (มีอยู่แล้ว) เพิ่ม `id` ในผลลัพธ์ | ใช้ `code` เป็นรหัสร่วม |

```
GET /api/integration/v1/agency-users?updatedSince=&page=&limit=      scope: read:agency-users (ใหม่)
→ { ok, page, total, data: [ { id, name, agencyCode, active, updatedAt,
                               projects: [ { code, name, status } ] } ] }
```

ไม่ส่งรหัสผ่าน ไม่ส่งข้อมูลลูกค้า · scope ใหม่ไม่อยู่ในค่าเริ่มต้นของคีย์

### 10.2 Agency Care — Agency Portal (สำหรับ `agency_user`)

```
GET    /api/agency-portal/v1/materials                  catalog เฉพาะรายการที่ agency_visible
GET    /api/agency-portal/v1/materials/:id
GET    /api/agency-portal/v1/projects                   โครงการที่เอเจนซี่นี้มีสิทธิ์
GET    /api/agency-portal/v1/requisitions               ของ Agency ตัวเองเท่านั้น
POST   /api/agency-portal/v1/requisitions               ต้องมี header Idempotency-Key
GET    /api/agency-portal/v1/requisitions/:id
PATCH  /api/agency-portal/v1/requisitions/:id           เฉพาะ draft / rejected
POST   /api/agency-portal/v1/requisitions/:id/submit
POST   /api/agency-portal/v1/requisitions/:id/cancel
POST   /api/agency-portal/v1/requisitions/:id/receive   ยืนยันรับของ
POST   /api/agency-portal/v1/requisitions/:id/payment-evidence
```

- ไม่มีช่อง `agencyId` ใน request — ใช้ค่าจากบัญชีที่ล็อกอิน
- ไม่รับราคา — `unitPrice`, `subtotal`, `vat`, `grandTotal` คำนวณที่เซิร์ฟเวอร์
- จำนวนคงเหลือที่เอเจนซี่เห็นควรเป็น "มี / เหลือน้อย / หมด" หรือตัวเลขจริง (ข้อ 12 เรื่องที่ 7)

### 10.3 Agency Care — ฝั่งพนักงาน (ต่อยอดจาก `/material-requests` เดิม)

```
POST /api/material-requests/:id/approve      ระบบดูระดับจากสถานะปัจจุบัน (L1 หรือ L2)
POST /api/material-requests/:id/reject       ต้องมีเหตุผล
POST /api/material-requests/:id/prepare
POST /api/material-requests/:id/ready
POST /api/material-requests/:id/issue        รับจำนวนที่จ่ายจริงรายบรรทัด + คลัง + หลักฐาน · ต้องมี Idempotency-Key
POST /api/material-requests/:id/payments     บันทึกการชำระ / คืนเงิน
GET  /api/material-requests/dashboard
GET  /api/material-requests/reports/:name?format=xlsx
```

endpoint เดิมของ `/inventory`, `/posm`, `/distributions` คงไว้ตามเดิม ไม่เปลี่ยน path และไม่เปลี่ยนรูปแบบผลลัพธ์

### 10.4 กติกาที่บังคับที่เซิร์ฟเวอร์

| เหตุการณ์ | ผล |
|---|---|
| เอเจนซี่ส่งคำขอ | `pending_l1` · บันทึกราคา snapshot |
| ระดับ 1 อนุมัติ | `pending_l2` |
| ระดับ 2 อนุมัติ | `approved` · จองสต็อก (ใต้ advisory lock เดิม) · ปฏิเสธถ้าของไม่พอ |
| ผู้อนุมัติเป็นผู้ขอ หรือคนเดียวกันอนุมัติสองระดับ | ปฏิเสธ |
| ระดับใดไม่อนุมัติ | `rejected` พร้อมเหตุผล · แจ้งเอเจนซี่ |
| Paid และยังชำระไม่ครบ | ห้าม issue |
| จ่ายของ | ตัดสต็อกตามจำนวนจริง · จ่ายไม่ครบเป็น `partially_issued` |
| ยกเลิกหลังอนุมัติ | คืนยอดจองที่ยังไม่ได้จ่าย |
| เอเจนซี่ยืนยันรับ | `completed` |
| แก้ประวัติอนุมัติหรือรายการสต็อกย้อนหลัง | ไม่มี endpoint ให้ทำ |

---

## 11. ช่องโหว่และความเสี่ยงที่พบในระบบปัจจุบัน

มาจากการอ่านโค้ด **ยังไม่ได้ทดลองกับระบบจริง** · ระดับความรุนแรงเป็นการประเมินของผู้ตรวจ

### 11.1 Agency Care

| # | ระดับ | เรื่อง | ที่อยู่ |
|---|---|---|---|
| S1 | สูง | รหัสผ่านบัญชีทดสอบระดับ super_admin ถูก commit อยู่ในเอกสาร พร้อม URL ของ Production ในไฟล์เดียวกัน — **ควรเปลี่ยนรหัสผ่านบัญชีนั้นทันที** | `docs/INTEGRATION_CHECKLIST.md` |
| S2 | สูง | ตอนบูต ระบบสร้างบัญชี admin ด้วยรหัสผ่านสำรองที่เขียนตายในโค้ดถ้าไม่ได้ตั้งตัวแปร และ**เปิดใช้งานบัญชีนั้นกลับเองถ้าถูกปิด** — `deploy.ps1` ไม่ได้ตั้งตัวแปรทั้งสอง | `api/src/prisma/prisma.service.ts` (`ensureAdminBootstrap`) |
| S3 | สูง | บัญชีที่ล็อกอินได้ทุกบัญชีเปลี่ยนสถานะใบขอซื้อเป็น `received` ได้ ซึ่ง**เพิ่มสต็อก** โดยไม่ตรวจสิทธิ์และไม่ตรวจลำดับสถานะ ยิงซ้อนกันอาจรับของซ้ำ | `api/src/pr/pr.service.ts` (`changeStatus`) |
| S4 | สูง (ถ้าเปิดบัญชีเอเจนซี่) | `agency_user` อ่านสต็อก บันทึกการแจกของทุกเอเจนซี่ และไฟล์หลักฐานได้ เพราะ `/inventory`, `/distributions`, `/posm/items` ไม่กันบัญชีภายนอก — และอีกประมาณ 90 controller ยังไม่ได้กัน | `api/src/common/internal-only.guard.ts` |
| S5 | กลาง | ส่งชื่อและเบอร์ลูกค้าไป Google Apps Script โดยไม่มีการยืนยันตัวตน URL เขียนตายในโค้ด | `api/src/deals/deals.service.ts` |
| S6 | กลาง | `POST /inventory/transactions` รับ body ดิบ ผู้เรียกตั้ง `refType`/`refId` เองได้ และลงรายการชนิด `distribution` ได้โดยไม่มีหลักฐาน | `api/src/inventory/inventory.controller.ts` |
| S7 | กลาง | สร้างหรือแก้รายการสินค้าพร้อมจำนวน เขียนยอดรวมตรง ๆ โดยไม่ลงสมุดสต็อก — รายการถัดไปจะทับยอดนั้นหาย | `api/src/posm/posm.service.ts` |
| S8 | กลาง | ไฟล์แนบไม่มี allowlist ชนิดไฟล์ และเสิร์ฟกลับแบบ `inline` ด้วย content type ที่ผู้อัปโหลดกำหนด | `api/src/attachments` |
| S9 | กลาง | CORS รับทุก origin พร้อม credentials (ตัวแปร `CORS_ORIGIN` ถูกตั้งแต่ไม่ถูกอ่าน) · CSP เป็นแบบรายงานอย่างเดียว | `api/src/main.ts` |
| S10 | ต่ำ | CSV export ไม่กัน formula injection · token อยู่ใน `localStorage` · refresh token เพิกถอนไม่ได้ | `web/src/utils/csvExport.ts`, `web/src/api/client.ts` |
| S11 | ต่ำ | ลิงก์ไฟล์หลักฐานในแท็บ Distribution เป็นลิงก์ตรงที่ไม่มี token แนบ — น่าจะเปิดไม่ได้ (401) | `web/src/components/inventory/DistributionTab.tsx` |

S4, S6, S7, S8 ต้องแก้เป็นส่วนหนึ่งของงานนี้ · S1, S2, S3, S5 อยู่นอกขอบเขตงานนี้แต่ควรให้เจ้าของระบบตัดสินใจโดยเร็ว

### 11.2 ความเสี่ยงของโครงการ

| ความเสี่ยง | ผลกระทบ | แนวทาง |
|---|---|---|
| Trunk ของ Agency Care เปลี่ยนเร็วมาก (ประมาณ 40 PR/สัปดาห์) | ชนกับงานของทีมอื่นในไฟล์เดียวกัน โดยเฉพาะ `prisma.service.ts`, `schema.prisma`, `Layout.tsx` | PR เล็ก ส่งบ่อย merge trunk ทุกวัน แยกโค้ดใหม่ไว้ในโมดูลของตัวเอง |
| ไม่มีเทสที่ต่อฐานข้อมูลจริง | การกันเบิกซ้ำไม่เคยถูกพิสูจน์กับ PostgreSQL | เพิ่มชุดเทส integration ที่รัน PostgreSQL จริงสำหรับการจอง การจ่าย และคำขอพร้อมกัน |
| Migration รันตอนบูตและกลืน error | การเปลี่ยน schema ล้มเงียบ ๆ ได้ | ขั้นตอนใหม่ไม่กลืน error · รันผ่าน migration job ก่อน deploy |
| รัน instance เดียว pool ฐานข้อมูลเล็ก | advisory lock ตัวเดียวทั้งระบบทำให้การอนุมัติและการจ่ายเข้าคิวกัน | รับได้ที่ปริมาณปัจจุบัน — วัดผลบน staging |
| การจับคู่ Booking ↔ Agency Care ต้องทำด้วยมือรอบแรก | บัญชีเอเจนซี่ที่ยังไม่ผูกจะเข้าใช้ไม่ได้ | รายงานรายการที่ยังไม่ผูก + หน้าจอให้แอดมินผูก |
| ข้อมูลยอดขายถูกเขียนจากสามทาง | ตัวเลข `totalUnitsSold` เพี้ยนถ้าเปิดพร้อมกัน | ไม่แตะในงานนี้ — แจ้งไว้ให้ตัดสินใจแยก |

---

## 12. เรื่องที่ต้องตัดสินก่อนเริ่ม

| # | เรื่อง | ข้อเสนอของผู้ตรวจ |
|---|---|---|
| 1 | **ต้นทางของข้อมูล Agency** — ข้อกำหนดเขียนว่า Booking แต่ของจริงอยู่ที่ Agency Care | Agency Care เป็นต้นทางของ Agency · Booking เป็นต้นทางของบัญชีเอเจนซี่และโครงการ |
| 2 | **เอเจนซี่เข้าใช้ทางไหน** — หน้าจอใน Booking (ทาง A) หรือเข้า Agency Care ด้วย SSO จาก Booking (ทาง B) | ทาง B โดยต้องทำ guard ปิดเป็นค่าเริ่มต้นก่อน |
| 3 | **Agency Manager (ผู้อนุมัติระดับ 1) คือใคร** — Booking ไม่มีข้อมูลนี้ | พนักงานของบริษัทที่ดูแลเอเจนซี่นั้น (ตำแหน่ง `agency_support_manager` หรือผู้รับผิดชอบใน `AgencyAssignment`) ไม่ใช่คนของเอเจนซี่ |
| 4 | **Marketing Manager (ผู้อนุมัติระดับ 2) คือใคร** — ระบบมีบทบาท `marketing` แต่ไม่มีระดับผู้จัดการ | รายชื่อผู้อนุมัติที่ตั้งค่าได้ในระบบ ไม่เขียนตายในโค้ด |
| 5 | **Paid** — ราคารวมหรือไม่รวม VAT, อัตรา VAT, ใครบันทึกการชำระเงิน, ต้องออกใบแจ้งหนี้หรือใบเสร็จหรือไม่ | ระบบบันทึกค่าใช้จ่ายและสถานะชำระเท่านั้น ไม่ออกเอกสารภาษี · ฝ่ายการเงินหรือ Marketing Manager เป็นผู้บันทึก |
| 6 | **ยอดสต็อกแยกตามโครงการ** — ต้องการยอดแยกจริง หรือแค่รู้ว่าคลังไหนเป็นของโครงการไหน | ผูกคลังกับโครงการ (หนึ่งคลังหนึ่งโครงการ) ไม่เพิ่มมิติโครงการในยอดคงเหลือ |
| 7 | **สิ่งที่เอเจนซี่เห็น** — จำนวนคงเหลือจริงหรือแค่สถานะ, เห็นสินค้าทุกรายการหรือเฉพาะที่เปิดให้, ต้องจัดการหมวดหมู่เองหรือไม่ | แสดงสถานะ (มี / เหลือน้อย / หมด) · เฉพาะรายการที่เปิดให้ · หมวดหมู่คงเป็น 4 ค่าเดิมไปก่อน |

เรื่องเพิ่มเติมที่ควรรู้: รูปแบบเลขคำขอปัจจุบันคือ `MR-YYYYMMDD-NN` (ตัวอย่างในข้อกำหนดเป็น `MR-2026-00001`) — เสนอให้คงรูปแบบเดิมเพื่อไม่กระทบคำขอที่มีอยู่

---

## 13. แผนงาน การทดสอบ และการ deploy

### 13.1 ลำดับงานที่เสนอ (หลังอนุมัติ)

| ลำดับ | งาน | ระบบ |
|---|---|---|
| 0 | Guard ปิดเป็นค่าเริ่มต้นสำหรับ `agency_user` + แก้ S4, S6, S7, S8 + ชุดเทส integration กับ PostgreSQL จริง | Agency Care |
| 1 | รหัสร่วม: `User.agencyCode` และ endpoint `agency-users` (Booking) · `users.agency_id`, `projects.booking_code`, งานซิงก์และ `booking_sync_runs` (Agency Care) | ทั้งสอง |
| 2 | ตารางรายการคำขอ + ย้ายข้อมูลจาก JSON · อนุมัติ 2 ระดับ · สถานะใหม่ · จ่ายบางส่วน | Agency Care |
| 3 | Free/Paid: ราคา, snapshot, การชำระเงิน, กันจ่ายของก่อนชำระ | Agency Care |
| 4 | Agency Portal: API + หน้า Catalog / Cart / My Requests + SSO จาก Booking | ทั้งสอง |
| 5 | Approval Center, Stock Management, Distribution (ต่อยอดหน้าเดิม), การแจ้งเตือน | Agency Care |
| 6 | Dashboard, รายงาน, Excel export | Agency Care |
| 7 | UAT บน staging, ตรวจสิทธิ์, สำรองข้อมูล, ซ้อม rollback, ขออนุมัติ Production | ทั้งสอง |

ภาพหน้าจออ้างอิงสองภาพที่ส่งมา (หน้า catalog แบบการ์ดพร้อมสรุปคำสั่ง และหน้าตะกร้าพร้อมสรุปคำขอ) จะใช้เป็นแนวของหน้า Catalog และ Cart ในลำดับที่ 4
โดยใช้คอมโพเนนต์ MUI ของ Agency Care ที่มีอยู่

### 13.2 การทดสอบ

| กลุ่ม | สิ่งที่ทดสอบ | ชนิด |
|---|---|---|
| การเชื่อมต่อ | ซิงก์โครงการและบัญชีเอเจนซี่, จับคู่ไม่ได้, ซ้ำ, Booking ล่ม, rate limit | unit + integration (จำลอง Booking) |
| สิทธิ์ | `agency_user` ถูกปฏิเสธทุก route นอก portal, เห็นเฉพาะ Agency ตัวเอง, แก้ `agencyId` ใน request ไม่มีผล | integration ระดับ HTTP ไล่ทุก route |
| คำขอ | สร้าง, ส่ง, idempotency, ราคา snapshot, ราคาจาก client ถูกเมิน | unit + integration |
| อนุมัติ | สองระดับ, ห้ามอนุมัติของตัวเอง, คนเดียวอนุมัติสองระดับไม่ได้, ปฏิเสธต้องมีเหตุผล | unit |
| สต็อก | จอง, ตัด, จ่ายบางส่วน, ยกเลิกคืนยอดจอง, **คำขอพร้อมกันแย่งของชิ้นสุดท้าย** | integration กับ PostgreSQL จริง |
| การชำระ | Paid ยังไม่ชำระจ่ายของไม่ได้, ชำระบางส่วน, คืนเงิน | unit + integration |
| หลักฐาน | ต้องมีไฟล์ก่อนจ่าย, ชนิดไฟล์, สิทธิ์ดาวน์โหลด | integration |
| รายงาน | ยอดตรงกับสมุดสต็อก, Excel เปิดได้, กัน formula injection | unit |
| ของเดิม | หน้า `/inventory`, `/posm`, คำขอแบบเดิม ทำงานเหมือนเดิม | เทสเดิมทั้งชุดต้องผ่าน |

### 13.3 Deploy และ rollback

1. พัฒนาบนสาขาแยกจาก trunk ของแต่ละ repo · ทุกส่วนใหม่อยู่หลัง feature flag ที่ปิดเป็นค่าเริ่มต้น
2. Staging ของ Agency Care: สร้างหรือใช้ `agency-care-staging` ที่มีฐานข้อมูลแยก · Booking ใช้ API key สำหรับทดสอบแยกจากของจริง
3. ก่อน Production: สำรองฐานข้อมูล, รัน migration ผ่าน job, deploy แบบ canary ไม่รับ traffic, ตรวจ, แล้วจึงย้าย traffic
4. เปิด flag ทีละขั้น: ฝั่งพนักงานก่อน แล้วจึงเปิดให้เอเจนซี่กลุ่มทดลอง
5. Rollback: ปิด flag → ย้อน revision → (เฉพาะเมื่ออนุมัติ) รันสคริปต์ down
6. **ไม่ deploy Production และไม่แก้ข้อมูล Production โดยไม่ได้รับอนุญาตเป็นครั้ง ๆ**

---

## 14. สิ่งที่ยืนยันไม่ได้จากการอ่านโค้ด

- มีบัญชี `agency_user` อยู่ใน Production ของ Agency Care แล้วหรือไม่ และพนักงาน Agency Support ถือบทบาทอะไร
- ยอดสต็อกรวมกับยอดต่อคลังใน Production ตรงกันอยู่หรือไม่ และมีคำขอเบิกค้างอยู่กี่ใบ
- คอลัมน์ `posm_items.reorder_point` ถูกสร้างใน Production อย่างไร — ไม่พบ SQL ที่สร้างใน repo
- บริการ `ctn-booking-…` ที่เส้นทาง A ส่งไปยังทำงานอยู่หรือไม่ และมี dead letter ค้างเท่าไร
- งาน `agency-care-sync` ของ Booking มีตารางเวลารันอยู่หรือไม่
- Staging ของ Agency Care ถูกสร้างไว้แล้วหรือยัง และค่า max-instances จริงของ Production
- SMTP ของ Agency Care ตั้งค่าไว้ใน Production หรือไม่ (ไม่พบใน `deploy.ps1`)
- ผลการรันชุดทดสอบของ Agency Care (ไม่ได้รัน)
- พฤติกรรมจริงของช่องโหว่ในหัวข้อ 11 (อ่านโค้ดอย่างเดียว)
- ประวัติการ merge ของสาขาต่าง ๆ (clone แบบ shallow)
- จำนวนบัญชีเอเจนซี่ใน Booking และมีกี่บัญชีที่ผูกกับ Agency ใน Agency Care ได้ทันทีด้วยชื่อหรือรหัส
