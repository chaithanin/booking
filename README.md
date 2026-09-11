# CHAITHANIN BOOKING SYSTEM

ระบบบริหารการขาย/จองยูนิตคอนโดและบ้าน (LOVEIT, LUMINA, Olympus City Garden, Harmonia, City Garden Tower และโครงการอื่น)
หน้าจอและฟังก์ชันตามแอป `condo-sales-inventory-dashboard` เดิม แต่ย้ายข้อมูลทั้งหมดจาก Google Sheets / Firebase
มาอยู่บน **PostgreSQL (Cloud SQL)** และรันบน **Cloud Run** โปรเจค GCP `ctn-booking`

## ฟีเจอร์

- **Seller view** — เลือกโครงการ / ตึก / ชั้น, แผนผังชั้นแบบคลิกได้ (floor plan + จุดห้อง), matrix ทุกตึก, ตัวกรองราคา/ประเภท/โควตา/สถานะ, ค้นหาเลขห้อง, KPI ยูนิตว่าง
- **รายละเอียดห้อง** — รูปแบบห้อง, ราคา TC / TQ / FQ, ค่าจอง, แกลเลอรีรูป, สร้างใบเสนอราคา, Admin override สถานะ
- **การจอง** — สถานะ `Available → Pending → Waiting Payment → Booked`, ล็อกห้องกันจองซ้ำ 2 นาที, คืนสถานะอัตโนมัติเมื่อค้างเกิน 10 นาที, ตรวจโควตาต่างชาติ 49% ตามพื้นที่ (โครงการ LOVEIT) ฝั่งเซิร์ฟเวอร์, บันทึกประวัติทุกการเปลี่ยนสถานะ
- **ใบเสนอราคา** — สร้าง/พิมพ์ PDF, รายการใบเสนอราคา (เอเจนซี่เห็นเฉพาะของตนเอง), เอเจนซี่ส่งคำขอให้ Admin/Sales อนุมัติ + แจ้งเตือน LINE
- **Manager view** — Executive Insights, กราฟสถานะ/ตึก, ส่งออก Excel, Matrix report PDF
- **Room Management** (Menu → Room Management) — ตารางห้องทุกโครงการแบบแบ่งหน้า ค้นหา/กรอง/เรียงฝั่งเซิร์ฟเวอร์, คลิกแถวเพื่อแก้ไขใน side drawer (ข้อมูลทั่วไป / ราคา TC·TQ·FQ / โควตา / สถานะ / หมายเหตุ), แก้สถานะ·โควตา·ราคาแบบ inline, ประวัติการแก้ไขรายฟิลด์ (View History), กันแก้ทับกันด้วยเลข version, Export Excel/CSV, Template และ Import (อัปเดตเฉพาะคอลัมน์ที่มีในไฟล์)
- **มือถือ/แท็บเล็ต** — เลย์เอาต์ responsive, ติดตั้งเป็นแอป (PWA: `manifest.webmanifest` + `sw.js` แคชไฟล์ build/รูปแผนผัง ไม่แคช `/api`), แถบแจ้งเมื่อออฟไลน์
- **ภาษา** — สลับ EN / ไทย ได้จากเมนู (จำค่าในเบราว์เซอร์) คำแปลอยู่ใน `src/i18n.tsx`
- **ผู้ใช้และสิทธิ์** — User Management, สิทธิ์รายผู้ใช้ (โครงการ/ตึก/ฟังก์ชัน รวม `room.view / room.edit / room.price_edit / room.status_edit / room.delete`), สิทธิ์เอเจนซี่รายโครงการ, Agency Partner Portal
- **คิวหน้าจอ TV** — Queue Manager / Queue Display (พร้อมเสียงเรียกคิว)
- **Map Editor** — ปรับพิกัดจุดห้องบนแผนผัง

## เทคโนโลยี

| ส่วน | เทคโนโลยี |
| --- | --- |
| Frontend | React 19 + Vite 6 + Tailwind CSS 4, Framer Motion, Recharts, jsPDF |
| Backend | Express 5 (TypeScript) + Prisma 6 + PostgreSQL 16 |
| Auth | JWT (7 วัน) + รหัสผ่าน scrypt — ไม่มีรหัสผ่านแบบ plain text อีกต่อไป |
| Deploy | Docker → Artifact Registry → Cloud Run (+ Cloud SQL, Secret Manager, Cloud Build) |

## เริ่มต้นใช้งานบนเครื่อง

```bash
docker compose up -d      # PostgreSQL 16 ที่ localhost:5432 (user/pass/db = booking)
npm install               # ติดตั้ง dependencies และ generate Prisma Client
cp .env.example .env      # ใส่ SESSION_SECRET (production บังคับ อย่างน้อย 16 ตัวอักษร)
npm run db:migrate        # สร้างตาราง
npm run db:seed           # ผู้ใช้เริ่มต้น + ห้องตัวอย่าง (LOVEIT A–D, LUMINA)
npm run dev               # เปิด http://localhost:3000 (Vite dev server ฝังใน Express)
```

ผู้ใช้เริ่มต้น (เปลี่ยนรหัสผ่านทันทีที่ **Menu → User Management**):

| ผู้ใช้ | รหัสผ่าน | สิทธิ์ |
| --- | --- | --- |
| `admin` | `admin1234` (หรือ `SEED_ADMIN_PASSWORD`) | Admin |
| `risingstar`, `anna`, `dee`, … | `123456` (หรือ `SEED_STAFF_PASSWORD`) | Sales / Agency ตามระบบเดิม |

รหัสหน้าจอเรียกคิว: `QUEUE_PASSWORD` (ค่าเริ่มต้น `qq`)

## นำเข้าข้อมูลห้องจริง (จาก Google Sheet เดิม)

1. เปิด Google Sheet ที่ Apps Script เดิมใช้ → **File → Download → CSV** (ชีตห้อง) — คอลัมน์เดิมใช้ได้เลย
   (`Project, Building, Floor, Room, Status, Size, View, Price, PriceTC, PriceFQ, PriceTQ, Type, Quota, Customer, Mobile, Sale, Agency, Note, BookingID, LastUpdate`)
2. นำเข้าผ่าน API ด้วยสคริปต์ (ทำได้จากเครื่องไหนก็ได้ที่ต่อเว็บได้):
   ```bash
   npm run import:rooms -- rooms.csv --url https://<cloud-run-url> --user admin --password '<รหัส admin>'
   # เพิ่ม --replace ถ้าต้องการลบห้องที่ไม่อยู่ในไฟล์ออกด้วย (เฉพาะโครงการที่อยู่ในไฟล์)
   ```
   ระบบตรวจจับโครงการ/ตึก/ชั้นจากชื่อและเลขห้องด้วยตรรกะเดียวกับแอปเดิม
3. ถ้าไม่ต้องการห้องตัวอย่างบน production ให้รัน seed ด้วย `SEED_SAMPLE_DATA=false` (ดู docs/deploy-gcp.md)

## Deploy บน Google Cloud

โปรดักชัน: **https://booking.chaithanin.com**

```bash
gcloud auth login && gcloud config set project ctn-booking
./deploy/setup-gcp.sh        # ตั้งค่าครั้งแรก + build + migrate + deploy + seed
```

**CI/CD อัตโนมัติ:** ทุก Pull Request รัน GitHub Actions (typecheck → build → migrate → smoke test)
และทุก merge เข้า `main` Cloud Build จะ build → migrate Cloud SQL → deploy Cloud Run → ตรวจ `/api/health` ให้เอง
รายละเอียดและการแก้ปัญหาอยู่ใน [docs/deploy-gcp.md](docs/deploy-gcp.md)

## คำสั่งอื่น ๆ

| คำสั่ง | ใช้ทำอะไร |
| --- | --- |
| `npm run build` / `npm start` | build (Vite + esbuild) และรันแบบ production |
| `npm run typecheck` | ตรวจ TypeScript ทั้ง frontend และ server |
| `npm run db:migrate:dev -- --name xxx` | สร้าง migration ใหม่หลังแก้ `prisma/schema.prisma` |
| `npm run db:studio` | Prisma Studio ดู/แก้ข้อมูล |
| `npm run import:rooms -- <file>` | นำเข้าห้องจาก CSV/JSON |
| `npm run smoke -- --url <url>` | smoke test เซิร์ฟเวอร์ (health, rooms, login) |

## โครงสร้างโปรเจค

```
index.html, vite.config.ts   # Vite SPA
src/                         # Frontend (React)
  App.tsx                    # หน้าหลักทุก view (seller / matrix / manager / user-manager / ...)
  components/                # FloorPlan, MatrixView, RoomDetailsModal, QuotationModal, Queue*, ...
  services/api.ts            # เรียก API ห้อง/ใบเสนอราคา
  services/*Permission.ts    # สิทธิ์ผู้ใช้ / เอเจนซี่
  lib/apiClient.ts           # fetch + JWT
  constants.ts               # โครงการ + พิกัดแผนผัง LOVEIT / LUMINA
server/                      # Backend (Express + Prisma)
  index.ts                   # เซิร์ฟเวอร์ + เสิร์ฟ frontend
  auth.ts                    # JWT, scrypt, middleware
  routes/                    # auth, rooms, users, agency, quotations, misc (queue, room details, LINE, Allkons)
  lib/rooms.ts               # normalize ข้อมูลห้อง, กติกาโควตา
prisma/                      # schema, migrations, seed.mjs
scripts/import-rooms.mjs     # นำเข้าห้องจาก CSV/JSON
server/lib/rateLimit.ts, logging.ts, storage.ts  # จำกัดการเดารหัส, request/error log (JSON), Cloud Storage รูปห้อง
deploy/ops-hardening.sh      # backup Cloud SQL + bucket รูป + uptime alert (รันใน Cloud Shell)
scripts/build-marina-import.mjs   # รวมชีต rooms.csv + ไฟล์สถานะ Marina เป็นไฟล์นำเข้าครบทุกคอลัมน์
scripts/data/marina-status-2026-09-09.csv  # สถานะห้อง Marina ล่าสุด (Sold/Reserved/Available)
public/                      # รูปแผนผัง/โลโก้โครงการ (โลโก้ Marina: MGB.png แทนที่ด้วยไฟล์จริงได้)
Dockerfile, docker/, cloudbuild.yaml, deploy/setup-gcp.sh, docs/
legacy-nextjs/               # แอปเวอร์ชันแรก (Next.js) เก็บไว้อ้างอิง ลบได้
```

## API หลัก

| Method | Path | สิทธิ์ | ใช้ทำอะไร |
| --- | --- | --- | --- |
| POST | `/api/auth/login` | – | ล็อกอิน รับ JWT (ล็อกอินผิดเกิน 10 ครั้ง/บัญชี หรือ 20 ครั้ง/IP ใน 15 นาที → 429) |
| POST | `/api/auth/change-password` | login | เปลี่ยนรหัสผ่านตัวเอง (ยืนยันรหัสเดิม, ใหม่ ≥ 8 ตัวอักษร) — เมนู → Change Password |
| GET | `/api/rooms` | – / login | ห้องทั้งหมด (รูปแบบเดียวกับ Sheet เดิม) — ไม่ล็อกอินจะไม่เห็นชื่อลูกค้า/เบอร์โทร/Sale/Agency/Booking ID; รองรับ `If-None-Match` → 304 |
| POST | `/api/rooms/update` | login | เปลี่ยนสถานะ/ข้อมูลจอง (ล็อก + โควตา) |
| GET | `/api/rooms/logs` | login | ประวัติการเปลี่ยนสถานะ |
| GET | `/api/admin/rooms/list` | room.view | รายการห้องแบ่งหน้า `?page&limit&search&project&building&floor&type&quota&status&sort&order` |
| GET | `/api/admin/rooms/facets` | room.view | ค่าตัวกรอง (โครงการ, ตึกตามโครงการ, ชั้น, ประเภท, โควตา, สถานะ) |
| PATCH | `/api/admin/rooms/:id` | room.edit / room.price_edit / room.status_edit | แก้ไขบางฟิลด์ + ตรวจ `version` (409 ถ้ามีคนแก้ก่อน) + audit log |
| GET | `/api/admin/rooms/:id/history` | room.view | ประวัติการแก้ไขรายฟิลด์ (ใคร เมื่อไร ค่าเดิม → ค่าใหม่) |
| DELETE | `/api/admin/rooms/:id` | room.delete | ลบห้อง |
| POST | `/api/admin/rooms/import` | admin | นำเข้าห้อง (upsert = อัปเดตเฉพาะคอลัมน์ที่มีในไฟล์ / replace) + รวมชื่อโครงการ |
| POST | `/api/admin/rooms/normalize-projects` | admin | รวมชื่อโครงการที่สะกดต่างกัน / ตัด NO ACTIVE |
| GET / PUT | `/api/users`, `/api/users/:id/permissions` | login / admin | ผู้ใช้และสิทธิ์ |
| GET / POST | `/api/admin/agency-permissions` | login / admin | สิทธิ์เอเจนซี่ |
| GET / POST | `/api/quotations`, `/api/quotation-requests` | login | ใบเสนอราคาและคำขออนุมัติ |
| GET / POST | `/api/admin/webhooks/status`, `/deliveries`, `/deliveries/:id/retry`, `/retry-failed`, `/test`, `/replay` | admin | Webhook → Agency Care: สถานะคิว, ส่งซ้ำ, ทดสอบ, ส่งประวัติย้อนหลัง (ตั้ง `AGENCY_CARE_WEBHOOK_URL` + `AGENCY_CARE_WEBHOOK_SECRET`) |
| GET / POST / DELETE | `/api/queue` | รหัสคิว (`x-queue-key`) หรือ login | เรียกคิวหน้าจอ TV |
| PUT | `/api/room-details/:key` | admin | คำอธิบาย/รูปห้อง — ถ้าตั้ง `GCS_BUCKET` รูปจะถูกอัปโหลดขึ้น Cloud Storage แทน base64 ใน DB |
| POST | `/api/admin/room-details/migrate-images` | admin | ย้ายรูป base64 เดิมทั้งหมดขึ้น Cloud Storage (รันครั้งเดียว, รันซ้ำได้) |
| GET / PUT | `/api/room-details/:key` | – / admin | รายละเอียดและรูปห้อง |

## Project Management

เมนู Project Management: โครงการ → อาคาร → ชั้น → ห้อง, โลโก้, แปลนชั้นแบบคลิกได้ (พิกัดห้อง), Site Plan, Room Types, Import Excel พร้อม preview, Clone, Dashboard — ดู [docs/project-management.md](docs/project-management.md)

## Integration API

ระบบภายนอก (Agency Care ฯลฯ) ดึงข้อมูลจาก Booking ด้วย API key ผ่าน `/api/integration/v1/*` (อ่านอย่างเดียว, สร้างคีย์ที่ Menu → Integrations) — ดู [docs/integration-api.md](docs/integration-api.md)

## Mango RE (ตรวจสอบข้อมูลต้นทาง)

`npm run mango:probe` (ต้องมี `MANGO_USER`/`MANGO_PASS`) ตรวจแบบอ่านอย่างเดียวว่า Mango RE ให้ข้อมูลที่ใช้นำเข้าห้องครบไหม และอยู่ที่ dataset/field ไหน — ดู [docs/mango-re.md](docs/mango-re.md)

## Permissions

กำหนดสิทธิ์รายผู้ใช้ (โครงการ/ตึก/ฟังก์ชัน) และ templates ที่เมนู Permission Management — ดู [docs/permissions.md](docs/permissions.md)

`npm run mango:sync` ซิงก์ราคา/สถานะห้องจาก Mango RE เข้า Booking ตามตาราง — ดู [docs/mango-re.md](docs/mango-re.md) ข้อ 8
