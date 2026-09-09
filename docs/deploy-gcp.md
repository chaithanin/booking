# Deploy บน Google Cloud (โปรเจค `ctn-booking`)

สถาปัตยกรรมที่ใช้

| ส่วน | บริการ GCP | หมายเหตุ |
| --- | --- | --- |
| เว็บแอป (React + Express) | **Cloud Run** service `booking` | ขยาย/ย่อ instance อัตโนมัติ, HTTPS ให้เอง, region `asia-southeast1` (สิงคโปร์) |
| ฐานข้อมูล | **Cloud SQL for PostgreSQL 16** instance `booking-db` | เชื่อมผ่าน Cloud SQL connector (unix socket `/cloudsql/...`) ไม่เปิด public IP ให้แอป |
| Migration / seed | **Cloud Run Jobs** `booking-migrate`, `booking-seed` | ใช้ image เดียวกับเว็บ รันคำสั่ง `prisma migrate deploy` / `node prisma/seed.mjs` |
| Image | **Artifact Registry** repo `booking` | สร้างโดย Cloud Build |
| ความลับ | **Secret Manager** `booking-database-url`, `booking-session-secret` | ฉีดเข้า Cloud Run เป็น env var |
| CI/CD | **Cloud Build** (`cloudbuild.yaml`) | build → push → migrate → deploy |

## โดเมน

โปรดักชันใช้โดเมน **https://booking.chaithanin.com** (Cloud Run domain mapping / DNS ชี้ไปที่ service `booking`)
ตรวจสถานะใบรับรอง SSL ได้ด้วย `gcloud beta run domain-mappings describe --domain=booking.chaithanin.com --region=asia-southeast1`

## ตั้งค่าครั้งแรก

ต้องมี [gcloud CLI](https://cloud.google.com/sdk/docs/install) ที่ล็อกอินด้วยบัญชีที่เป็น Owner/Editor ของโปรเจค และเปิด billing แล้ว

```bash
gcloud auth login
gcloud config set project ctn-booking

./deploy/setup-gcp.sh
```

สคริปต์ทำทุกอย่างให้ (เปิด API, สร้าง Cloud SQL, secret, service account, jobs, build และ deploy ครั้งแรก, seed ผู้ใช้เริ่มต้น)
ตอนจบจะพิมพ์ URL ของแอป ล็อกอินด้วย `admin / admin1234` แล้ว **เปลี่ยนรหัสผ่านทันที** ที่ Menu → User Management

ถ้าไม่ต้องการห้องตัวอย่าง (LOVEIT/LUMINA สมมติ) ให้ตั้ง env `SEED_SAMPLE_DATA=false` ที่ job `booking-seed` ก่อน execute:

```bash
gcloud run jobs update booking-seed --region=asia-southeast1 --update-env-vars=SEED_SAMPLE_DATA=false
gcloud run jobs execute booking-seed --region=asia-southeast1 --wait
```

## นำเข้าข้อมูลห้องจริงจาก Google Sheet

ดาวน์โหลดชีตห้องเป็น CSV แล้วรันจากเครื่องที่มี Node.js (ไม่ต้องอยู่บน GCP):

```bash
npm run import:rooms -- rooms.csv --url https://booking-xxxxx-as.a.run.app --user admin --password '<รหัส admin>'
```

- คอลัมน์ใช้ชื่อเดียวกับชีตเดิม ระบบตรวจจับโครงการ/ตึก/ชั้นให้เอง
- ห้องที่มีอยู่แล้ว (โครงการ + เลขห้องเดียวกัน) จะถูกอัปเดต ห้องใหม่จะถูกเพิ่ม
- เพิ่ม `--replace` ถ้าต้องการลบห้องที่ไม่อยู่ในไฟล์ (เฉพาะโครงการที่ปรากฏในไฟล์)
- ก่อนนำเข้าครั้งแรกบน production ควรลบห้องตัวอย่างด้วย `--replace` หรือ seed ด้วย `SEED_SAMPLE_DATA=false`

### รวมชื่อโครงการที่สะกดต่างกัน

ตัวนำเข้ารวมชื่อโครงการที่ต่างกันแค่ช่องว่าง/ขีด และตัดคำต่อท้าย `NO ACTIVE` / `NO ACTVE` ให้อัตโนมัติ
(เช่น `MARINA GOLDEN BAY VICTORIA- NO ACTIVE` → `MARINA GOLDEN BAY VICTORIA` และบันทึก `NO ACTIVE` ไว้ในช่อง Note)
ถ้าต้องการรวมชื่อของข้อมูลที่อยู่ในฐานข้อมูลแล้วโดยไม่นำเข้าใหม่:

```bash
TOKEN=$(curl -s -X POST https://booking.chaithanin.com/api/auth/login -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<รหัส admin>"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
curl -s -X POST https://booking.chaithanin.com/api/admin/rooms/normalize-projects -H "Authorization: Bearer $TOKEN"
```

ผลลัพธ์แสดงจำนวนที่เปลี่ยนชื่อ (`renamed`) / รวมห้องซ้ำ (`merged`) และจำนวนห้องต่อโครงการ

## CI/CD อัตโนมัติ

```
Pull Request ──► GitHub Actions (CI)            merge เข้า main ──► Cloud Build trigger booking-main (CD)
                 typecheck → build → migrate       build image → push Artifact Registry → migrate Cloud SQL
                 → seed → start → smoke test       → deploy Cloud Run → ตรวจ /api/health
                 → docker build
```

- **CI** (`.github/workflows/ci.yml`) รันทุก PR และทุก push ไป `main` บน PostgreSQL 16 จริง
  ถ้าขั้นไหนล้ม PR จะขึ้นกากบาท ไม่ควร merge จนกว่าจะเขียว
- **CD** (`cloudbuild.yaml`) รันโดย trigger เมื่อมี commit ใหม่บน `main` เท่านั้น
  ทุก build จะรัน `prisma migrate deploy` ก่อน deploy ถ้า migration ล้มจะไม่ deploy เวอร์ชันใหม่
  และขั้นสุดท้าย `verify` จะ curl `/api/health` ของ service ถ้าไม่ตอบ `"db":"ok"` build จะ FAIL
- สถานะ: [Actions](https://github.com/chaithanin/booking/actions) และ
  [Cloud Build history](https://console.cloud.google.com/cloud-build/builds?project=ctn-booking)

ตั้ง trigger (ทำครั้งเดียว ตั้งไว้แล้วในโปรเจค `ctn-booking`):

```bash
# 1) เชื่อม repo ผ่านหน้าเว็บ (2nd-gen connection):
#    https://console.cloud.google.com/cloud-build/triggers/connect?project=ctn-booking
# 2) สร้าง trigger
gcloud builds triggers create github --name=booking-main --region=asia-southeast1 \
  --repository=projects/ctn-booking/locations/asia-southeast1/connections/booking-github/repositories/booking \
  --branch-pattern='^main$' --build-config=cloudbuild.yaml
```

แนะนำเปิด branch protection ที่ GitHub → Settings → Branches → `main`:
**Require status checks to pass** เลือก `typecheck · build · smoke test` เพื่อกัน merge โค้ดที่ CI แดง

**Deploy ด้วยมือ** (กรณี trigger ไม่ทำงาน) จากโฟลเดอร์โปรเจค:

```bash
gcloud builds submit --config=cloudbuild.yaml --substitutions=_TAG=$(git rev-parse --short HEAD)
```

ตรวจ production หลัง deploy ได้จากเครื่องไหนก็ได้:

```bash
npm run smoke -- --url https://booking.chaithanin.com
```

## เปลี่ยน schema ฐานข้อมูล

1. แก้ `prisma/schema.prisma`
2. สร้างไฟล์ migration บนเครื่อง (ต้องมี PostgreSQL local เช่น `docker compose up -d`):
   ```bash
   npm run db:migrate:dev -- --name <ชื่อการเปลี่ยนแปลง>
   ```
3. commit โฟลเดอร์ `prisma/migrations/` แล้ว push — Cloud Build จะ apply ให้บน Cloud SQL

## ล้างฐานข้อมูลแล้วเริ่มใหม่ (ข้อมูลหายทั้งหมด)

ใช้เมื่อ migration ล้มเพราะมีตารางเก่าค้างอยู่ หรือต้องการเริ่มจากศูนย์ระหว่างทดสอบ:

```bash
gcloud run jobs execute booking-migrate --region=asia-southeast1 --wait --args=reset
gcloud builds submit --config=cloudbuild.yaml --substitutions=_TAG=$(git rev-parse --short HEAD)   # migrate + deploy ใหม่
gcloud run jobs execute booking-seed --region=asia-southeast1 --wait
```

## ดู log / แก้ปัญหา

```bash
gcloud run services logs read booking --region=asia-southeast1 --limit=100
gcloud run jobs executions list --job=booking-migrate --region=asia-southeast1
gcloud builds list --limit=5
```

- **แอปขึ้น error `SESSION_SECRET must be set`** → secret `booking-session-secret` ไม่ถูกผูกกับ service ตรวจด้วย `gcloud run services describe booking --region=asia-southeast1`
- **เชื่อม DB ไม่ได้** → ตรวจว่า service/job มี `--set-cloudsql-instances=ctn-booking:asia-southeast1:booking-db` และ service account มี role `roles/cloudsql.client`
- **ต้องการเข้า DB โดยตรง** → `gcloud sql connect booking-db --user=booking --database=booking` (ใช้รหัสผ่านจาก secret: `gcloud secrets versions access latest --secret=booking-database-url`)

## ค่าใช้จ่ายโดยประมาณ

- Cloud Run: จ่ายตามการใช้งาน (min-instances=0) ทีมเล็กแทบไม่มีค่าใช้จ่าย
- Cloud SQL `db-f1-micro` + SSD 10GB: ประมาณ 10–15 USD/เดือน (เป็นส่วนที่คิดเงินตลอดเวลา)
  ถ้าต้องการประหยัดช่วงทดสอบ หยุด instance ได้ด้วย `gcloud sql instances patch booking-db --activation-policy=NEVER`

## รันบนเครื่อง

```bash
docker compose up -d          # PostgreSQL 16 ที่ localhost:5432
cp .env.example .env          # DATABASE_URL ชี้ไป localhost อยู่แล้ว ใส่ SESSION_SECRET
npm install
npm run db:migrate            # สร้างตาราง
npm run db:seed               # ผู้ใช้เริ่มต้น + ห้องตัวอย่าง
npm run dev                   # http://localhost:3000
```

## ตัวแปรสภาพแวดล้อมเพิ่มเติมบน Cloud Run (ถ้าต้องการ)

```bash
gcloud run services update booking --region=asia-southeast1 \
  --update-env-vars=BOOKING_HOLD_MINUTES=10,QUEUE_PASSWORD=qq \
  --update-secrets=LINE_CHANNEL_ACCESS_TOKEN=booking-line-token:latest
```
ดูรายการทั้งหมดใน `.env.example`
