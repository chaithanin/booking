#!/usr/bin/env bash
# ตั้งค่าความปลอดภัย/ความพร้อมใช้งานของ production ตามผล Audit (รันใน Cloud Shell ได้เลย รันซ้ำได้)
#   1. Cloud SQL: automated backup ทุกวัน + point-in-time recovery + เก็บ backup 14 ชุด
#   2. Cloud Storage bucket สำหรับรูปรายละเอียดห้อง (public read) + สิทธิ์ให้ service account ของ Cloud Run
#   3. ตั้ง env GCS_BUCKET ให้ Cloud Run แล้วย้ายรูป base64 เดิมขึ้น bucket
#   4. Uptime check /api/health ทุก 5 นาที + alert ทางอีเมล
#   5. (แสดงคำสั่ง) log-based alert เมื่อมี 5xx
#
# ใช้:  bash deploy/ops-hardening.sh [--skip-backup] [--skip-storage] [--skip-alerts]
#   env ที่ปรับได้: PROJECT_ID REGION SERVICE SQL_INSTANCE RUN_SA BUCKET ALERT_EMAIL ADMIN_USER ADMIN_PASSWORD
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${REGION:-asia-southeast1}"
SERVICE="${SERVICE:-booking}"
SQL_INSTANCE="${SQL_INSTANCE:-booking-db}"
RUN_SA="${RUN_SA:-booking-run}"
RUN_SA_EMAIL="${RUN_SA}@${PROJECT_ID}.iam.gserviceaccount.com"
BUCKET="${BUCKET:-${PROJECT_ID}-booking-media}"
ALERT_EMAIL="${ALERT_EMAIL:-}"
ADMIN_USER="${ADMIN_USER:-admin}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-}"

skip() { [[ " $* " == *" --skip-$1 "* ]]; }
say() { printf '\n\033[1;36m== %s\033[0m\n' "$*"; }

gcloud config set project "$PROJECT_ID" >/dev/null
say "โปรเจค $PROJECT_ID / region $REGION / service $SERVICE"

# ---------- 1) Cloud SQL backup + PITR ----------
if ! skip backup "$@"; then
  say "1) Cloud SQL automated backup + point-in-time recovery ($SQL_INSTANCE)"
  gcloud sql instances patch "$SQL_INSTANCE" \
    --backup-start-time=19:00 \
    --enable-point-in-time-recovery \
    --retained-backups-count=14 \
    --retained-transaction-log-days=7 \
    --quiet
  gcloud sql instances describe "$SQL_INSTANCE" \
    --format='table(settings.backupConfiguration.enabled,settings.backupConfiguration.startTime,settings.backupConfiguration.pointInTimeRecoveryEnabled,settings.backupConfiguration.backupRetentionSettings.retainedBackups)'
  echo "backup ด้วยมือได้ทันที: gcloud sql backups create --instance=$SQL_INSTANCE"
fi

# ---------- 2) Cloud Storage bucket สำหรับรูปห้อง ----------
if ! skip storage "$@"; then
  say "2) Cloud Storage bucket gs://$BUCKET (รูปรายละเอียดห้อง, อ่านสาธารณะ)"
  if ! gcloud storage buckets describe "gs://$BUCKET" >/dev/null 2>&1; then
    gcloud storage buckets create "gs://$BUCKET" --location="$REGION" --uniform-bucket-level-access --public-access-prevention
  fi
  # ต้องปิด public access prevention เพื่อให้หน้าเว็บโหลดรูปตรงจาก storage.googleapis.com
  gcloud storage buckets update "gs://$BUCKET" --no-public-access-prevention
  gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member=allUsers --role=roles/storage.objectViewer >/dev/null
  gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:${RUN_SA_EMAIL}" --role=roles/storage.objectAdmin >/dev/null
  # CORS เผื่อหน้าเว็บวาดรูปลง canvas (ใบเสนอราคา)
  printf '[{"origin":["*"],"method":["GET","HEAD"],"responseHeader":["Content-Type"],"maxAgeSeconds":3600}]' > /tmp/cors.json
  gcloud storage buckets update "gs://$BUCKET" --cors-file=/tmp/cors.json

  say "3) ตั้ง GCS_BUCKET ให้ Cloud Run แล้วย้ายรูปเดิม"
  gcloud run services update "$SERVICE" --region="$REGION" --update-env-vars="GCS_BUCKET=$BUCKET" --quiet
  URL="$(gcloud run services describe "$SERVICE" --region="$REGION" --format='value(status.url)')"
  if [[ -n "$ADMIN_PASSWORD" ]]; then
    TOKEN="$(curl -sf -X POST "$URL/api/auth/login" -H 'Content-Type: application/json' \
      -d "{\"username\":\"$ADMIN_USER\",\"password\":\"$ADMIN_PASSWORD\"}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')"
    echo "ก่อนย้าย:"; curl -sf "$URL/api/admin/storage/status" -H "Authorization: Bearer $TOKEN"; echo
    curl -sf -X POST "$URL/api/admin/room-details/migrate-images" -H "Authorization: Bearer $TOKEN"; echo
    echo "หลังย้าย:"; curl -sf "$URL/api/admin/storage/status" -H "Authorization: Bearer $TOKEN"; echo
  else
    echo "ข้ามการย้ายรูปเดิม (ตั้ง ADMIN_PASSWORD=... แล้วรันใหม่ หรือเรียกเอง):"
    echo "  curl -X POST $URL/api/admin/room-details/migrate-images -H 'Authorization: Bearer <token>'"
  fi
fi

# ---------- 4) Uptime check + alert ----------
if ! skip alerts "$@"; then
  say "4) Uptime check /api/health + alert"
  gcloud services enable monitoring.googleapis.com >/dev/null
  HOST="$(gcloud run services describe "$SERVICE" --region="$REGION" --format='value(status.url)' | sed 's#https://##')"
  CUSTOM_HOST="${CUSTOM_HOST:-booking.chaithanin.com}"
  for h in "$CUSTOM_HOST" "$HOST"; do
    NAME="booking-health-${h//./-}"
    if ! gcloud monitoring uptime list-configs --format='value(displayName)' 2>/dev/null | grep -qx "$NAME"; then
      gcloud monitoring uptime create "$NAME" \
        --resource-type=uptime-url --resource-labels="host=$h,project_id=$PROJECT_ID" \
        --protocol=https --path=/api/health --port=443 --period=5 --timeout=10 \
        --matcher-content='"db":"ok"' --matcher-type=contains-string >/dev/null && echo "สร้าง uptime check $NAME"
    else
      echo "มี uptime check $NAME แล้ว"
    fi
  done

  if [[ -n "$ALERT_EMAIL" ]]; then
    CH="$(gcloud monitoring channels list --filter="type=email AND labels.email_address=$ALERT_EMAIL" --format='value(name)' | head -1)"
    if [[ -z "$CH" ]]; then
      CH="$(gcloud monitoring channels create --display-name="Booking ops ($ALERT_EMAIL)" --type=email --channel-labels="email_address=$ALERT_EMAIL" --format='value(name)')"
      echo "สร้าง notification channel $CH"
    fi
    cat > /tmp/uptime-policy.json <<JSON
{
  "displayName": "Booking down (uptime /api/health)",
  "combiner": "OR",
  "conditions": [{
    "displayName": "uptime check failing",
    "conditionThreshold": {
      "filter": "metric.type=\\"monitoring.googleapis.com/uptime_check/check_passed\\" AND resource.type=\\"uptime_url\\"",
      "comparison": "COMPARISON_GT", "thresholdValue": 1, "duration": "300s",
      "aggregations": [{"alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_NEXT_OLDER", "crossSeriesReducer": "REDUCE_COUNT_FALSE", "groupByFields": ["resource.label.host"]}]
    }
  }],
  "notificationChannels": ["$CH"]
}
JSON
    if ! gcloud monitoring policies list --format='value(displayName)' | grep -qx "Booking down (uptime /api/health)"; then
      gcloud monitoring policies create --policy-from-file=/tmp/uptime-policy.json >/dev/null && echo "สร้าง alert policy: Booking down"
    else
      echo "มี alert policy Booking down แล้ว"
    fi
  else
    echo "ไม่ได้ตั้ง ALERT_EMAIL — สร้างเฉพาะ uptime check (ตั้ง ALERT_EMAIL=you@example.com แล้วรันใหม่เพื่อให้แจ้งเตือนทางอีเมล)"
  fi

  say "5) log-based alert สำหรับ 5xx (สร้างใน Console → Logging → Logs-based metrics ได้ด้วย)"
  cat <<'TXT'
gcloud logging metrics create booking_5xx --description="Booking API 5xx" \
  --log-filter='resource.type="cloud_run_revision" AND resource.labels.service_name="booking" AND severity>=ERROR'
จากนั้นสร้าง alert policy จาก metric logging/user/booking_5xx (threshold > 0 ใน 5 นาที) ใน Console → Monitoring → Alerting
TXT
fi

say "เสร็จ — ตรวจสอบได้ที่ Console → SQL → Backups, Storage → gs://$BUCKET, Monitoring → Uptime checks"
