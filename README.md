# Booking for Sale — ระบบจองยูนิตขาย

เว็บแอปสำหรับทีมขายอสังหาริมทรัพย์ ใช้จัดการ **โครงการ → ยูนิต → ลูกค้า / เอเจนซี่ → การจอง**
ครอบคลุมตั้งแต่บันทึกข้อมูลลูกค้าที่สอบถามเข้ามา จนถึงจองยูนิต ยืนยันเงินจอง และปิดการโอน

## ฟีเจอร์

- **ล็อกอินและสิทธิ์ผู้ใช้** — 3 บทบาท: ผู้ดูแลระบบ (ADMIN), Closer / ผู้จัดการ (CLOSER), Sales Rep (SALES)
- **ภาพรวม** — จำนวนยูนิตว่าง / จองแล้ว / ขายแล้ว, การจองที่รอยืนยัน, มูลค่าจองที่รอโอน
- **โครงการ** — เพิ่มโครงการ (ทำเล, ไฮไรส์/โลว์ไรส์/บ้าน, สถานะการขาย) และดูยูนิตในแต่ละโครงการ
- **ยูนิต** — เพิ่มยูนิต (เลขห้อง, ชั้น, ประเภท, ตร.ม., ราคา, วิว) และกรองตามสถานะ/โครงการ
- **ลูกค้า** — เก็บข้อมูล 5 จุดสำหรับ Closer: งบประมาณ, ประเภทห้อง, สัญชาติ/อายุ, อยู่ในไทยหรือต่างประเทศ, ซื้อครั้งแรกหรือเคยซื้อ
- **เอเจนซี่** — รายชื่อเอเจนซี่ที่พาลูกค้ามา พร้อมสถานะ VIP
- **การจอง** — จองได้เฉพาะยูนิตที่ว่าง, ราคาตั้งต้นเติมให้อัตโนมัติ, บันทึกเงินจอง / Sales Rep / Closer
  และเปลี่ยนสถานะได้ตามลำดับ
- **ติดตามลูกค้า / นัดหมาย** — บันทึกโทรติดตาม วิดีโอคอล นัดเข้าออฟฟิศ พาชมโครงการ พร้อมกำหนดวัน,
  หน้ารวมรายการเลยกำหนด / วันนี้ / ค้างทั้งหมด, ติ๊กเสร็จได้
- **แก้ไข / ลบ** — โครงการ ยูนิต ลูกค้า เอเจนซี่ (ลบไม่ได้ถ้ามีการจองผูกอยู่)
- **รายงานคอมมิชชั่นเอเจนซี่** — สรุปรายเอเจนซี่และรายการย่อย กรองตามเดือนที่จอง
  อัตราคอมมิชชั่นถูกบันทึกไว้กับการจอง ณ วันจอง การเปลี่ยนอัตราภายหลังไม่กระทบรายการเก่า

## สิทธิ์ตามบทบาท

| ความสามารถ | SALES | CLOSER | ADMIN |
| --- | :-: | :-: | :-: |
| ดูข้อมูลทั้งหมด, เพิ่มโครงการ/ยูนิต/ลูกค้า/เอเจนซี่, จองยูนิต, บันทึกติดตาม | ✓ | ✓ | ✓ |
| แก้ไขข้อมูลลูกค้า | ✓ | ✓ | ✓ |
| เปลี่ยนสถานะการจอง (ยืนยัน / โอน / ยกเลิก) | | ✓ | ✓ |
| ดูรายงานคอมมิชชั่น | | ✓ | ✓ |
| แก้ไข/ลบ โครงการ ยูนิต เอเจนซี่ ลูกค้า | | | ✓ |
| จัดการผู้ใช้ | | | ✓ |

ผู้ใช้เริ่มต้นจาก seed (เปลี่ยนรหัสผ่านที่เมนู "บัญชีของฉัน" หลังล็อกอิน):

| ชื่อผู้ใช้ | รหัสผ่าน | บทบาท |
| --- | --- | --- |
| `admin` | `admin1234` | ADMIN |
| `closer` | `closer1234` | CLOSER |
| `sales` | `sales1234` | SALES |

## สถานะการจองและผลต่อยูนิต

| การจอง | ความหมาย | สถานะยูนิต |
| --- | --- | --- |
| `PENDING` | รอยืนยัน | จองแล้ว |
| `CONFIRMED` | ยืนยันแล้ว (วางเงินจอง) | จองแล้ว |
| `COMPLETED` | โอนกรรมสิทธิ์แล้ว | ขายแล้ว |
| `CANCELLED` | ยกเลิก | ว่าง (กลับมาขายได้) |

การเปลี่ยนสถานะทำงานใน transaction เดียวกับการอัปเดตยูนิต จึงไม่เกิดการจองซ้ำ

## เทคโนโลยี

- [Next.js 16](https://nextjs.org) (App Router, Server Actions) + React 19 + TypeScript
- Tailwind CSS 4
- [Prisma 6](https://www.prisma.io) + PostgreSQL 16 (Cloud SQL บน production, `docker compose` บนเครื่อง)
- Zod สำหรับตรวจสอบข้อมูลฟอร์มฝั่งเซิร์ฟเวอร์
- Session cookie เซ็นด้วย HMAC (ไม่ต้องใช้ไลบรารีภายนอก) ตรวจที่ `src/proxy.ts` และยืนยันกับฐานข้อมูลใน `src/lib/auth.ts`

## เริ่มต้นใช้งานบนเครื่อง

```bash
docker compose up -d   # PostgreSQL 16 ที่ localhost:5432 (user/pass/db = booking)
npm install            # ติดตั้ง dependencies และ generate Prisma Client
cp .env.example .env   # DATABASE_URL ชี้ localhost อยู่แล้ว ใส่ SESSION_SECRET (production บังคับ อย่างน้อย 16 ตัวอักษร)
npm run db:migrate     # สร้างตารางจาก prisma/migrations
npm run db:seed        # ผู้ใช้เริ่มต้น + ข้อมูลตัวอย่าง (2 โครงการ, 7 ยูนิต, ลูกค้า/เอเจนซี่/การจอง อย่างละ 1)
npm run dev            # เปิด http://localhost:3000
```

## Deploy บน Google Cloud

โปรเจค `ctn-booking` ใช้ Cloud Run + Cloud SQL (PostgreSQL) + Cloud Build ตั้งค่าครั้งแรกด้วยคำสั่งเดียว:

```bash
gcloud auth login && gcloud config set project ctn-booking
./deploy/setup-gcp.sh
```

รายละเอียด, การตั้ง trigger deploy อัตโนมัติ, และการแก้ปัญหา อยู่ใน [docs/deploy-gcp.md](docs/deploy-gcp.md)

## คำสั่งอื่นๆ

| คำสั่ง | ใช้ทำอะไร |
| --- | --- |
| `npm run build` / `npm start` | build และรันแบบ production |
| `npm run lint` | ตรวจโค้ดด้วย ESLint |
| `npm run typecheck` | ตรวจ TypeScript |
| `npm run db:migrate` | apply migration ที่มีอยู่ (ใช้บน production ด้วย) |
| `npm run db:migrate:dev -- --name xxx` | สร้าง migration ใหม่หลังแก้ schema |
| `npm run db:studio` | เปิด Prisma Studio ดู/แก้ข้อมูล |

## โครงสร้างโปรเจค

```
prisma/
  schema.prisma        # โมเดล Project, Unit, Agency, Customer, Booking, FollowUp, User
  migrations/          # SQL migration (apply ด้วย prisma migrate deploy)
  seed.mjs             # ผู้ใช้เริ่มต้น + ข้อมูลตัวอย่าง
Dockerfile, docker/    # image สำหรับ Cloud Run (โหมด web / migrate / seed)
cloudbuild.yaml        # pipeline: build → push → migrate → deploy
deploy/setup-gcp.sh    # ตั้งค่า GCP ครั้งแรก
docs/deploy-gcp.md     # คู่มือ deploy
src/
  proxy.ts             # ตรวจ session cookie ก่อนเข้าทุกหน้า (ยกเว้น /login)
  app/                 # หน้าเว็บ (App Router)
    page.tsx           # ภาพรวม
    login/             # เข้าสู่ระบบ
    account/           # เปลี่ยนรหัสผ่าน
    users/             # จัดการผู้ใช้ (ADMIN)
    projects/          # โครงการ + รายละเอียด + แก้ไขโครงการ/ยูนิต
    units/             # รายการยูนิตทั้งหมด
    customers/         # ลูกค้า + รายละเอียด/แก้ไข/ติดตาม
    agencies/          # เอเจนซี่ + รายละเอียด/แก้ไข/คอมมิชชั่น
    bookings/          # การจอง + ฟอร์มจองใหม่
    followups/         # รายการติดตาม/นัดหมายทั้งหมด
    reports/           # รายงานคอมมิชชั่น (ADMIN/CLOSER)
  components/          # UI ที่ใช้ร่วมกัน (ตาราง, การ์ด, ฟอร์ม, ปุ่มยืนยันลบ)
  lib/
    actions.ts         # Server Actions ทั้งหมด พร้อม validation และตรวจสิทธิ์
    auth.ts            # รหัสผ่าน (scrypt), session token, สิทธิ์ตามบทบาท
    commission.ts      # สูตรคำนวณคอมมิชชั่น
    constants.ts       # สถานะ, ประเภท, กติกาการเปลี่ยนสถานะ
    format.ts          # จัดรูปแบบเงินบาท/วันที่/เปอร์เซ็นต์
    prisma.ts          # Prisma Client singleton
```

## สิ่งที่ยังไม่มี (ทำต่อได้)

- ส่งออก Excel / PDF ของรายงานและรายการจอง
- แนบไฟล์เอกสาร (สัญญาจอง, สลิปเงินจอง) กับการจอง
- แจ้งเตือนนัดหมาย (LINE / อีเมล)
- แก้ไขรายละเอียดการจองหลังบันทึก (ราคา/เงินจอง) พร้อมประวัติการแก้ไข
