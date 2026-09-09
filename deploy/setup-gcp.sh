#!/usr/bin/env bash
# ตั้งค่า GCP ครั้งแรกสำหรับโปรเจค booking (รันซ้ำได้ ข้ามสิ่งที่มีอยู่แล้ว)
#
# ต้องมี: gcloud CLI ที่ล็อกอินแล้ว (gcloud auth login) และมีสิทธิ์ Owner/Editor ในโปรเจค + เปิด billing แล้ว
# ใช้งาน:  ./deploy/setup-gcp.sh            (ใช้ค่าเริ่มต้นด้านล่าง)
#          PROJECT_ID=ctn-booking REGION=asia-southeast1 ./deploy/setup-gcp.sh
#
# สิ่งที่สร้าง:
#   1. เปิด API ที่จำเป็น (Cloud Run, Cloud SQL, Artifact Registry, Cloud Build, Secret Manager)
#   2. Artifact Registry repo สำหรับเก็บ image
#   3. Cloud SQL (PostgreSQL 16) + database + user (รหัสผ่านสุ่ม)
#   4. Secret Manager: booking-database-url, booking-session-secret
#   5. Service account "booking-run" (สิทธิ์ Cloud SQL Client + อ่าน secret) และให้ Cloud Build deploy ได้
#   6. Cloud Run Jobs: booking-migrate, booking-seed (ใช้ image เดียวกับเว็บ)
#   7. build + migrate + deploy ครั้งแรกด้วย cloudbuild.yaml
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-ctn-booking}"
REGION="${REGION:-asia-southeast1}"          # Singapore ใกล้ไทยที่สุด
SERVICE="${SERVICE:-booking}"
REPO="${REPO:-booking}"
SQL_INSTANCE="${SQL_INSTANCE:-booking-db}"
SQL_TIER="${SQL_TIER:-db-f1-micro}"          # ราคาถูกสุด; ใช้งานจริงหนักๆ ให้เปลี่ยนเป็น db-g1-small หรือ db-custom-1-3840
DB_NAME="${DB_NAME:-booking}"
DB_USER="${DB_USER:-booking}"
RUN_SA="${RUN_SA:-booking-run}"

IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${SERVICE}"
RUN_SA_EMAIL="${RUN_SA}@${PROJECT_ID}.iam.gserviceaccount.com"
CONNECTION_NAME="${PROJECT_ID}:${REGION}:${SQL_INSTANCE}"

log() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

gcloud config set project "$PROJECT_ID" >/dev/null
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"

log "1/7 เปิด API"
gcloud services enable \
  run.googleapis.com sqladmin.googleapis.com artifactregistry.googleapis.com \
  cloudbuild.googleapis.com secretmanager.googleapis.com iam.googleapis.com \
  cloudresourcemanager.googleapis.com

log "2/7 Artifact Registry: ${REPO}"
if ! gcloud artifacts repositories describe "$REPO" --location="$REGION" >/dev/null 2>&1; then
  gcloud artifacts repositories create "$REPO" --repository-format=docker --location="$REGION" \
    --description="Booking for Sale images"
fi

log "3/7 Cloud SQL PostgreSQL: ${SQL_INSTANCE} (${SQL_TIER})"
if ! gcloud sql instances describe "$SQL_INSTANCE" >/dev/null 2>&1; then
  gcloud sql instances create "$SQL_INSTANCE" \
    --database-version=POSTGRES_16 --edition=ENTERPRISE --tier="$SQL_TIER" --region="$REGION" \
    --storage-type=SSD --storage-size=10GB --storage-auto-increase \
    --backup-start-time=19:00 --availability-type=zonal
fi
if ! gcloud sql databases describe "$DB_NAME" --instance="$SQL_INSTANCE" >/dev/null 2>&1; then
  gcloud sql databases create "$DB_NAME" --instance="$SQL_INSTANCE"
fi

log "4/7 Secret Manager"
if ! gcloud secrets describe booking-database-url >/dev/null 2>&1; then
  DB_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-28)"
  if gcloud sql users list --instance="$SQL_INSTANCE" --format='value(name)' | grep -qx "$DB_USER"; then
    gcloud sql users set-password "$DB_USER" --instance="$SQL_INSTANCE" --password="$DB_PASSWORD"
  else
    gcloud sql users create "$DB_USER" --instance="$SQL_INSTANCE" --password="$DB_PASSWORD"
  fi
  printf 'postgresql://%s:%s@localhost/%s?host=/cloudsql/%s&schema=public' \
    "$DB_USER" "$DB_PASSWORD" "$DB_NAME" "$CONNECTION_NAME" \
    | gcloud secrets create booking-database-url --data-file=- --replication-policy=automatic
  echo "   สร้าง user ${DB_USER} และเก็บ DATABASE_URL ไว้ใน secret แล้ว (รหัสผ่านไม่ถูกพิมพ์ออกมา)"
else
  echo "   มี secret booking-database-url อยู่แล้ว ข้าม"
fi
if ! gcloud secrets describe booking-session-secret >/dev/null 2>&1; then
  openssl rand -hex 32 | tr -d '\n' \
    | gcloud secrets create booking-session-secret --data-file=- --replication-policy=automatic
fi

log "5/7 Service account และสิทธิ์"
if ! gcloud iam service-accounts describe "$RUN_SA_EMAIL" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$RUN_SA" --display-name="Booking Cloud Run runtime"
fi
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:${RUN_SA_EMAIL}" \
  --role=roles/cloudsql.client --condition=None >/dev/null
for s in booking-database-url booking-session-secret; do
  gcloud secrets add-iam-policy-binding "$s" --member="serviceAccount:${RUN_SA_EMAIL}" \
    --role=roles/secretmanager.secretAccessor >/dev/null
done
# Cloud Build ต้อง อ่าน source จาก GCS, เขียน log, push image, deploy Cloud Run, รัน job และใช้ service account ด้านบนได้
# โปรเจคใหม่ Cloud Build ใช้ Compute Engine default SA; โปรเจคเก่าใช้ *@cloudbuild.gserviceaccount.com — ให้สิทธิ์ทั้งคู่
CB_ROLES=(roles/storage.objectViewer roles/logging.logWriter roles/artifactregistry.writer roles/run.admin roles/iam.serviceAccountUser)
COMPUTE_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
for role in "${CB_ROLES[@]}"; do
  echo "   ให้สิทธิ์ ${role} แก่ ${COMPUTE_SA}"
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:${COMPUTE_SA}" \
    --role="$role" --condition=None >/dev/null
done
# โปรเจคเก่าอาจยังใช้ legacy Cloud Build SA (ถ้าไม่มีให้ข้าม)
LEGACY_CB_SA="${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com"
for role in "${CB_ROLES[@]}"; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:${LEGACY_CB_SA}" \
    --role="$role" --condition=None >/dev/null 2>&1 || true
done
echo "   สิทธิ์ของ ${COMPUTE_SA} ตอนนี้:"
gcloud projects get-iam-policy "$PROJECT_ID" --flatten="bindings[].members" \
  --filter="bindings.members:${COMPUTE_SA}" --format="value(bindings.role)" | sed 's/^/     - /'

log "6/7 Cloud Run Jobs (migrate / seed) — สร้างด้วย image ชั่วคราว จะถูกอัปเดตตอน build"
for job in migrate seed; do
  if ! gcloud run jobs describe "${SERVICE}-${job}" --region="$REGION" >/dev/null 2>&1; then
    gcloud run jobs create "${SERVICE}-${job}" --region="$REGION" \
      --image=gcr.io/cloudrun/hello --args="$job" \
      --set-cloudsql-instances="$CONNECTION_NAME" \
      --set-secrets=DATABASE_URL=booking-database-url:latest \
      --service-account="$RUN_SA_EMAIL" --max-retries=0 --task-timeout=10m
  fi
done

log "7/7 Build + migrate + deploy ครั้งแรก (ใช้เวลาประมาณ 5–10 นาที)"
TAG="$(git rev-parse --short HEAD 2>/dev/null || date +%Y%m%d%H%M%S)"
# สิทธิ์ IAM ที่เพิ่งให้ อาจใช้เวลา 1–2 นาทีกว่าจะมีผล จึงลองซ้ำได้สูงสุด 4 ครั้ง
for attempt in 1 2 3 4; do
  if gcloud builds submit --config=cloudbuild.yaml \
    --substitutions="_TAG=${TAG},_REGION=${REGION},_SERVICE=${SERVICE},_REPO=${REPO},_SQL_INSTANCE=${SQL_INSTANCE},_SERVICE_ACCOUNT=${RUN_SA}" \
    2> >(tee /tmp/booking-build.err >&2); then
    break
  fi
  if grep -q "storage.objects.get" /tmp/booking-build.err && [ "$attempt" -lt 4 ]; then
    echo "   สิทธิ์ยังไม่มีผล รอ 45 วินาทีแล้วลองใหม่ (ครั้งที่ $((attempt + 1))/4)..."
    sleep 45
  else
    echo "Build ล้มเหลว ดู log ด้านบน" >&2
    exit 1
  fi
done

log "seed ผู้ใช้เริ่มต้นและข้อมูลตัวอย่าง"
gcloud run jobs update "${SERVICE}-seed" --region="$REGION" --image="${IMAGE}:latest" --args=seed \
  --set-cloudsql-instances="$CONNECTION_NAME" --set-secrets=DATABASE_URL=booking-database-url:latest \
  --service-account="$RUN_SA_EMAIL" >/dev/null
gcloud run jobs execute "${SERVICE}-seed" --region="$REGION" --wait

URL="$(gcloud run services describe "$SERVICE" --region="$REGION" --format='value(status.url)')"
cat <<MSG

เสร็จแล้ว 🎉  เปิดใช้งานได้ที่: ${URL}
ล็อกอินครั้งแรก: admin / admin1234  (เปลี่ยนรหัสผ่านทันทีที่เมนู "บัญชีของฉัน")

ขั้นถัดไป (ทำครั้งเดียว): ตั้ง trigger ให้ deploy อัตโนมัติเมื่อ push ไป main
  1. เชื่อม GitHub กับ Cloud Build: https://console.cloud.google.com/cloud-build/triggers/connect?project=${PROJECT_ID}
  2. แล้วรัน:
     gcloud builds triggers create github --name=booking-main --region=${REGION} \\
       --repo-owner=chaithanin --repo-name=booking --branch-pattern='^main$' \\
       --build-config=cloudbuild.yaml --substitutions=_TAG='\$SHORT_SHA'
MSG
