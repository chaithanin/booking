# ตรวจข้อมูลโครงการ

เทียบข้อมูลที่อยู่ในระบบจริงกับแผ่น ROOM LAYOUT PLAN แล้วบอกว่าตรงไหนยังไม่ตรง
**อ่านอย่างเดียว ไม่เขียนอะไร**

มีไว้เพราะเคยเชื่อว่า "นำเข้าไฟล์แล้ว" โดยไม่ได้อ่านกลับมาดู ผลคือห้อง 120 ห้อง
ยังเป็นขนาดเดิมอยู่หลายวัน และลูกค้าเห็นขนาดผิดตลอดเวลานั้นโดยไม่มีอะไรเตือน

## ใช้งาน 3 ทาง — ตรรกะชุดเดียวกันทั้งหมด

ทั้งสามทางเรียก `GET /api/admin/projects/:id/check` ซึ่งคิดจาก `server/lib/projectCheck.ts`
ที่เดียว ผลจึงตรงกันเสมอ ไม่มีวันที่สองที่บอกไม่เหมือนกันแล้วไม่รู้จะเชื่ออันไหน

| ทาง | ใช้ตอนไหน |
|---|---|
| หน้าเว็บ: Project Management › **ตรวจข้อมูล** | หลังแก้ข้อมูลทุกครั้ง · เห็นธงเตือนบนแท็บตั้งแต่เปิดโครงการ |
| `node scripts/check-loveit.mjs` | ตรวจจาก Cloud Shell · คืนรหัส 1 เมื่อมีข้อไม่ผ่าน เอาไปต่อใน CI ได้ |
| `node scripts/notify-check.mjs` | ตั้งเวลารันแล้วแจ้งเข้า LINE เมื่อมีปัญหา |

## ตรวจอะไรบ้าง (10 ข้อ)

1. **ขนาดห้องตรงแผ่น** — เทียบขนาดห้องกับขนาดของแบบที่ผังกำหนดให้ตำแหน่งนั้น
2. **ห้องผูกกับแบบห้องที่มีอยู่จริง** — ห้องที่ `Room.type` ไม่ตรงกับแม่แบบไหนเลย
3. **ห้องผูกตรงกับแบบที่ผังกำหนด** — ต่างจากข้อ 2 ตรงที่แบบมีอยู่จริงแต่เป็นคนละแบบ **มองจากหน้าเว็บไม่เห็นเลย**
4. **ขนาดของแบบห้องตรงแผ่น**
5. **จำนวนห้องนอนของแบบห้องตรงแผ่น** — ตัวกรอง Studio / 1 Bedroom / 2 Bedroom กับช่องค้นหาของหน้าจอง
   อ่านจากเลขนี้ เพราะชื่อแบบห้องของ LOVEIT เป็น "A · TYPE 009" ซึ่งไม่บอกจำนวนห้องนอน
   เลขหายไป = เลือกตัวกรองแล้วห้องหายทั้งก้อนโดยไม่มีอะไรเตือน
   แก้ด้วย `FIELD=bedrooms FROM_PLAN=1 node scripts/set-room-type-field.mjs`
6. **แบบห้องมีราคา**
7. **แบบห้องมีจำนวนห้องน้ำ**
8. **แบบห้องมีรูป** — แบบที่ไม่มีรูปจะตกไปใช้ตารางรูปที่ฝังไว้ในโค้ด ซึ่งอิงเลขแบบชุดเก่าและบางตำแหน่งชี้ผิดแบบ
9. **ทุกแบบห้องมีห้องใช้** — แบบที่ค้างอยู่เฉยๆ ทำให้หน้าจัดการรกและเลือกผิดได้
10. **รหัสห้องยาวเท่ากันทั้งตึก** — จับห้องผีจาก Generate units ด้วย prefix ผิด (เช่น `A0101` แทน `A101`)

โครงการที่ยังไม่มีแผ่นอ้างอิงในระบบจะข้ามข้อที่ต้องใช้แผ่น (1, 3, 4, 5) ไม่ฟ้องว่าผิด
แผ่นอ้างอิงอยู่ที่ `scripts/data/loveit-room-types.json` และ `loveit-unit-suffix-types.json`
ถูก import เข้ามาให้ esbuild ฝังลง `dist` ตอน build (อิมเมจที่รันจริงคัดลอกแค่ `dist`)

## ตั้งแจ้งเตือนเข้า LINE

### 1. สร้างบอทใน LINE

1. เปิด [LINE Developers Console](https://developers.line.biz/console/) › สร้าง Provider
2. สร้าง Channel แบบ **Messaging API**
3. แท็บ **Messaging API** › **Channel access token (long-lived)** › Issue — เก็บไว้
4. เชิญบอทเข้ากลุ่มที่ต้องการให้แจ้งเตือน (สแกน QR ในหน้าเดียวกัน)

ปลายทางเลือกได้สองแบบ

- **ไม่ระบุ `LINE_TO`** — broadcast ให้ทุกคนที่เพิ่มบอทเป็นเพื่อน ตั้งง่ายสุด
- **ระบุ `LINE_TO`** — push เข้า `userId` หรือ `groupId` ที่ต้องการ
  (`groupId` ได้จาก webhook event ตอนบอทถูกเชิญเข้ากลุ่ม)

> LINE Notify ปิดบริการไปแล้ว สคริปต์นี้ใช้ Messaging API ไม่ใช่ LINE Notify

### 2. เก็บโทเค็นใน Secret Manager

```bash
PROJECT_ID=ctn-booking
REGION=asia-southeast1
SA=booking-run@$PROJECT_ID.iam.gserviceaccount.com

printf '%s' 'ใส่ channel access token ตรงนี้' | \
  gcloud secrets create line-notify-token --data-file=- --project=$PROJECT_ID

gcloud secrets add-iam-policy-binding line-notify-token \
  --member="serviceAccount:$SA" --role="roles/secretmanager.secretAccessor" --project=$PROJECT_ID
```

การสร้าง secret ไม่ได้ให้สิทธิ์อ่านกับใครโดยอัตโนมัติ แม้แต่ service account ที่จะใช้มันเอง

### 3. สร้าง Cloud Run Job

ใช้ image เดียวกับเว็บ — `scripts/` ถูกคัดลอกเข้าอิมเมจไว้แล้ว

```bash
IMAGE=$(gcloud run services describe booking --region=$REGION --project=$PROJECT_ID \
  --format='value(spec.template.spec.containers[0].image)')

gcloud run jobs create loveit-data-check \
  --image=$IMAGE --region=$REGION --service-account=$SA --project=$PROJECT_ID \
  --command=node --args=scripts/notify-check.mjs \
  --set-env-vars=BOOKING_API_URL=https://booking.chaithanin.com,PROJECTS=Project\ LOVEIT \
  --set-secrets=LINE_TOKEN=line-notify-token:latest,BOOKING_USER=booking-sync-user:latest,BOOKING_PASSWORD=booking-sync-password:latest \
  --max-retries=1 --task-timeout=5m
```

ลองรันดูก่อนว่าต่อ LINE ติดไหม (`ALWAYS=1` สั่งให้ส่งแม้ผ่านครบ)

```bash
gcloud run jobs execute loveit-data-check --region=$REGION --project=$PROJECT_ID \
  --update-env-vars=ALWAYS=1 --wait

gcloud logging read 'resource.type=cloud_run_job AND resource.labels.job_name=loveit-data-check' \
  --limit=30 --format='value(textPayload)' --project=$PROJECT_ID
```

ได้ข้อความใน LINE แล้วให้ปิด `ALWAYS` เพื่อให้ส่งเฉพาะตอนมีปัญหา

```bash
gcloud run jobs update loveit-data-check --region=$REGION --project=$PROJECT_ID \
  --remove-env-vars=ALWAYS
```

### 4. ตั้งเวลา

ทุกวันจันทร์ 9 โมงเช้า เวลาไทย

```bash
gcloud scheduler jobs create http loveit-data-check-weekly \
  --location=$REGION --project=$PROJECT_ID \
  --schedule='0 9 * * 1' --time-zone='Asia/Bangkok' \
  --uri="https://$REGION-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/$PROJECT_ID/jobs/loveit-data-check:run" \
  --http-method=POST --oauth-service-account-email=$SA
```

`cloudbuild.yaml` มี `loveit-data-check` อยู่ใน `_SYNC_JOBS` แล้ว ทุก deploy จะชี้ Job ไป image ใหม่ให้เอง
Job ที่ยังไม่ถูกสร้างจะถูกข้าม ไม่ทำให้ build ล้ม

## ดูข้อความก่อนส่งจริง

```bash
BOOKING_USER=… BOOKING_PASSWORD=… PROJECTS="Project LOVEIT" DRY_RUN=1 ALWAYS=1 \
  node scripts/notify-check.mjs
```
