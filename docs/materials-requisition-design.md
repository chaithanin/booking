# Marketing Materials Requisition — เอกสารออกแบบ (Phase 2)

สถานะ: **ร่างเพื่อตรวจและอนุมัติ — ยังไม่มีการเขียนโค้ด ไม่มี migration ที่รันจริง ไม่มี deploy**
ต่อจาก `docs/materials-requisition-audit.md` (Phase 1) · ฐานจาก 7 ข้อตัดสินที่คุณอนุมัติแล้ว และข้อกำหนดเพิ่มเติม 6 ข้อก่อนเริ่ม Development

ขอบเขตของเอกสาร: ฐานข้อมูล · สัญญา API ระหว่าง Booking กับ Agency Care · RBAC · Approval Workflow · การตัดสต็อกและกันเบิกซ้ำ · UI/UX · แผน migration/rollback/ทดสอบ

ข้อความที่ไม่ได้มาจากการอ่านโค้ดโดยตรงจะระบุว่า **สมมติฐาน** และรวมไว้ที่หัวข้อ 13 เพื่อขอยืนยัน

---

## สารบัญ

1. บันทึกการตัดสินใจที่อนุมัติแล้ว
2. หลักการและการรับประกันว่าไม่กระทบ Production
3. สถาปัตยกรรมและรหัสร่วม
4. ฐานข้อมูล
5. RBAC — Internal / External
6. API ระหว่าง Booking กับ Agency Care
7. API ของ Agency Care (Portal และพนักงาน)
8. Approval Workflow 2 ระดับ
9. Stock: การจอง การตัด และกันเบิกซ้ำ
10. ราคา VAT และการชำระเงิน
11. ประวัติและ Audit
12. UI/UX
13. สมมติฐานและเรื่องที่ขอยืนยัน
14. Migration, Rollback และ Feature flag
15. แผนทดสอบและเกณฑ์ผ่าน
16. ลำดับงานพัฒนา (เมื่ออนุมัติ)
17. สิ่งที่ยังยืนยันไม่ได้

---

## 1. บันทึกการตัดสินใจที่อนุมัติแล้ว

| # | เรื่อง | ผลตัดสิน |
|---|---|---|
| 1 | ต้นทางข้อมูล | Agency Care = Master ของ Agency · Booking = Master ของบัญชีเอเจนซี่และโครงการ · เชื่อมด้วย API · ใช้ Agency ID เป็นรหัสอ้างอิงกลาง · ห้ามข้อมูลซ้ำ |
| 2 | ช่องทางเข้าใช้ | ทาง B: เอเจนซี่เข้า Agency Care ผ่าน SSO จาก Booking · Default Deny สำหรับบัญชีภายนอก · อนุญาตเฉพาะหน้าที่เกี่ยวกับการเบิก Marketing Materials · ตรวจสิทธิ์ทั้ง Frontend, Backend, API |
| 3 | Agency Manager (L1) | พนักงานภายในที่รับผิดชอบเอเจนซี่นั้น (`agency_support_manager` หรือ `AgencyAssignment`) · เปลี่ยนได้โดยไม่แก้โค้ด |
| 4 | Marketing Manager (L2) | Configurable Approver จากหน้า Admin · เพิ่ม/เปลี่ยนได้ · มี Approval History และ Audit Log |
| 5 | Free/Paid และ VAT | รองรับทั้งสอง · ราคาไม่รวม/รวม VAT · VAT Rate ตั้งค่าได้ ค่าเริ่มต้น 7% · คำนวณก่อน VAT / VAT / สุทธิ อัตโนมัติ · รองรับไม่มี VAT · Finance บันทึกการชำระจริง · Marketing Manager อนุมัติค่าใช้จ่าย · ไม่ทำใบกำกับภาษี/ใบแจ้งหนี้/ใบเสร็จในระยะแรก |
| 6 | Stock | 1 Warehouse ต่อ 1 Project · ยอดผูกกับ Warehouse · ไม่แก้โครงสร้างเดิมโดยไม่จำเป็น · มี Stock Movement ตรวจย้อนหลังได้ |
| 7 | สิ่งที่เอเจนซี่เห็น | Available / Low Stock / Out of Stock เท่านั้น · เฉพาะรายการที่เปิดให้เบิก · คงหมวดเดิม 4 หมวด · ห้ามเห็นคลัง/รายการที่ไม่ได้รับอนุญาต |

**ข้อกำหนดเพิ่มเติมก่อน Development และที่เอกสารนี้ตอบ**

| ข้อกำหนด | อยู่ที่หัวข้อ |
|---|---|
| ออกแบบ API ระหว่าง Booking และ Agency Care ให้ชัดเจน | 6 |
| RBAC และแยก Internal / External | 5 |
| Approval 2 ระดับ รองรับปฏิเสธและส่งกลับแก้ไข | 8 |
| ประวัติการทำรายการ การอนุมัติ การตัด Stock | 11 |
| กันเบิกซ้ำและเกินคงเหลือ | 9 |
| ไม่กระทบ Production | 2 และ 14 |

---

## 2. หลักการและการรับประกันว่าไม่กระทบ Production

1. **Additive เท่านั้น** — เพิ่มตารางและคอลัมน์ที่มีค่าเริ่มต้นหรือ nullable ไม่ลบ ไม่เปลี่ยนชนิด ไม่แก้ข้อมูลเดิม
2. **ซ่อนหลัง feature flag** — ทุกพฤติกรรมใหม่ปิดเป็นค่าเริ่มต้น เปิดทีละส่วน ปิดกลับได้โดยไม่ต้อง deploy
3. **คำขอเดิมใช้ขั้นตอนเดิมต่อ** — แยกด้วย `flow_version` (1 = ขั้นเดียวแบบเดิม · 2 = ใหม่) endpoint และหน้าจอ `/inventory`, `/posm`, `/distributions`, `/material-requests` เดิมไม่เปลี่ยน path และรูปแบบผลลัพธ์
4. **Booking: ไม่แตะ flow การจอง** — เพิ่มแค่ endpoint อ่านอย่างเดียว 2 ตัว คอลัมน์ `agencyCode` (nullable) และ endpoint ออกบัตรผ่าน SSO ที่เปิดเฉพาะบัญชีเอเจนซี่ที่ผูกแล้ว ไม่แก้ Authentication เดิม (JWT, scrypt, `isAdmin`/`isAgency`)
5. **ไม่สร้าง Inventory ซ้อน** — ใช้ `posm_items`, `stock_locations`, `stock_balances`, `stock_transactions`, `stock_distributions`, `material_requests` เดิม
6. **ไม่สร้างข้อมูล Agency ซ้ำ** — Agency Care เป็นฝ่ายเดียวที่สร้าง `Agency` · การซิงก์จับคู่ด้วยรหัสเท่านั้น จับคู่ไม่ได้ = เข้าคิวให้คนตัดสิน ไม่สร้างใหม่เอง
7. **ลำดับ deploy ปลอดภัย** — guard ปิดบัญชีภายนอก (Default Deny) ต้อง deploy และพิสูจน์ก่อนที่จะมีบัญชีเอเจนซี่ล็อกอินได้
8. **ทำใน branch และ staging แยก** — ไม่ deploy Production ก่อนได้รับอนุญาตเป็นลายลักษณ์อักษรของคุณ ในทุกรอบ

---

## 3. สถาปัตยกรรมและรหัสร่วม

```mermaid
flowchart LR
  subgraph BK["Booking"]
    BU["User (isAgency) + agencyCode (ใหม่)"]
    BP["Project (code)"]
    BA["Integration API v1<br/>+ /agency-users (ใหม่, อ่านอย่างเดียว)"]
    BS["SSO ticket issuer (ใหม่)"]
  end
  subgraph AC["Agency Care"]
    AG["Agency (code) — Master"]
    SY["Booking Sync (ใหม่)"]
    GD["ExternalAccessGuard<br/>Default Deny (ใหม่)"]
    PT["Agency Portal API v1 (ใหม่)"]
    WF["Material Request v2<br/>L1/L2 · Free/Paid · Issue"]
    INV["Inventory เดิม<br/>balances · ledger · locations"]
  end
  BA -- "Agency Care ดึง (API key)" --> SY
  SY --> AG
  BS -. "ticket อายุ ≤ 60 วิ ใช้ครั้งเดียว" .-> GD
  GD --> PT --> WF --> INV
```

| สิ่งที่ต้องอ้างถึงกัน | รหัสร่วม | เก็บที่ |
|---|---|---|
| เอเจนซี่ | `Agency.code` (ใน Agency Care เป็น unique อยู่แล้ว) — นี่คือ "Agency ID" อ้างอิงกลาง | Booking: `User.agencyCode` · Agency Care: `agencies.code` |
| โครงการ | `Project.code` ของ Booking | Agency Care: `projects.booking_code` (ใหม่) |
| บัญชีเอเจนซี่ | username ของ Booking (`User.id`) | Agency Care: `users.booking_user_id` (ใหม่, unique) |

ทิศทางข้อมูล: **Agency Care ดึงจาก Booking** ด้วย API key ที่มีอยู่แล้ว (scope ใหม่ `read:agency-users`) Booking ไม่เขียนเข้า Agency Care ยกเว้นการยื่น SSO ticket ซึ่งผู้ใช้เป็นฝ่ายส่งเองผ่านเบราว์เซอร์

---

## 4. ฐานข้อมูล

ชื่อตารางและชนิดข้อมูลตามแบบของ Agency Care (`id TEXT` แบบ cuid, ชื่อคอลัมน์ snake_case, `TIMESTAMP(3)`) · เงินเป็น `NUMERIC(14,2)` · ทุกตารางใหม่คู่กับ model ใน `schema.prisma`

### 4.1 ภาพรวม

```mermaid
erDiagram
  agencies ||--o{ users : "agency_id (ใหม่)"
  agencies ||--o{ material_requests : agency_id
  projects ||--o| stock_locations : "project_id (ใหม่, 1:1)"
  projects ||--o{ material_requests : "project_id (ใหม่)"
  material_requests ||--|{ material_request_items : request_id
  material_requests ||--o{ material_request_approvals : request_id
  material_requests ||--o{ material_request_payments : request_id
  material_requests ||--o{ material_request_issues : request_id
  material_request_issues ||--o{ stock_transactions : "ref_type=mr_issue"
  posm_items ||--o{ material_request_items : item_id
  users ||--o{ material_role_assignments : user_id
```

### 4.2 คอลัมน์ที่เพิ่มในตารางเดิม (ทั้งหมด nullable หรือมีค่าเริ่มต้น)

| ตาราง | คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|---|
| `users` | `agency_id` | TEXT NULL → `agencies.id` | บัญชีภายนอกผูกเอเจนซี่ |
| `users` | `booking_user_id` | TEXT NULL UNIQUE | username ใน Booking |
| `projects` | `booking_code` | TEXT NULL UNIQUE | `Project.code` ของ Booking |
| `posm_items` | `image_path` | TEXT NULL | รูปสินค้า (private bucket) |
| `posm_items` | `pricing_type` | TEXT NOT NULL DEFAULT 'FREE' | `FREE` / `PAID` |
| `posm_items` | `unit_price` | NUMERIC(14,2) NULL | ราคาต่อหน่วย (Paid) |
| `posm_items` | `price_includes_vat` | BOOLEAN NOT NULL DEFAULT false | ราคาที่กรอกรวม VAT หรือไม่ |
| `posm_items` | `vat_applicable` | BOOLEAN NOT NULL DEFAULT true | false = ไม่มี VAT |
| `posm_items` | `agency_visible` | BOOLEAN NOT NULL DEFAULT false | เปิดให้เอเจนซี่เห็น/เบิก |
| `posm_items` | `max_per_request` | INT NULL | เพดานต่อคำขอ |
| `posm_items` | `low_stock_threshold` | INT NULL | เกณฑ์ Low Stock (ถ้า NULL ใช้ `reorder_point` เดิม) |
| `stock_locations` | `project_id` | TEXT NULL → `projects.id` | + unique บางส่วน (4.4) |
| `material_requests` | `flow_version` | SMALLINT NOT NULL DEFAULT 1 | 1 = เดิม · 2 = ใหม่ |
| `material_requests` | `request_type` | TEXT NOT NULL DEFAULT 'FREE' | `FREE`/`PAID` |
| `material_requests` | `project_id` | TEXT NULL | |
| `material_requests` | `fulfilment_method` | TEXT NULL | `PICKUP`/`DELIVERY` |
| `material_requests` | `delivery_address` | TEXT NULL | |
| `material_requests` | `requester_user_id` | TEXT NULL | ผู้ยื่น (บัญชีเอเจนซี่) |
| `material_requests` | `idempotency_key` | TEXT NULL | unique บางส่วน (4.4) |
| `material_requests` | `submit_round` | INT NOT NULL DEFAULT 0 | เพิ่มทุกครั้งที่ส่ง/ส่งซ้ำ |
| `material_requests` | `vat_rate` | NUMERIC(5,2) NULL | snapshot อัตรา VAT ตอนส่ง |
| `material_requests` | `subtotal_ex_vat`, `vat_amount`, `grand_total` | NUMERIC(14,2) NOT NULL DEFAULT 0 | ก่อน VAT / VAT / สุทธิ |
| `material_requests` | `payment_status` | TEXT NOT NULL DEFAULT 'NA' | `NA`/`UNPAID`/`PARTIAL`/`PAID`/`REFUNDED` |
| `material_requests` | `returned_level`, `returned_note` | SMALLINT / TEXT NULL | ผู้ส่งกลับล่าสุด |
| `material_requests` | `received_at`, `received_by_user_id`, `completed_at` | TIMESTAMP NULL | ยืนยันรับ/ปิดงาน |
| `stock_distributions` | `request_id`, `issue_id` | TEXT NULL | ผูกการส่งมอบกับคำขอ |

ค่าของ `stage` ใหม่เก็บในคอลัมน์ `stage` เดิม (เป็น TEXT อยู่แล้ว — ยืนยันแล้วจาก schema) ไม่ต้องเปลี่ยนชนิด

### 4.3 ตารางใหม่ 8 ตาราง

(Phase 1 เสนอ 4 ตาราง · เพิ่มเป็น 8 เพราะข้อกำหนดใหม่: Configurable Approver, ตั้งค่า VAT, การจ่ายของแบบมีหลายครั้ง, กัน SSO replay)

```sql
-- 1) รายการในคำขอ (แทน JSON items สำหรับ flow_version = 2)
CREATE TABLE IF NOT EXISTS material_request_items (
  id            TEXT PRIMARY KEY,
  request_id    TEXT NOT NULL REFERENCES material_requests(id) ON DELETE RESTRICT,
  item_id       TEXT NOT NULL REFERENCES posm_items(id)        ON DELETE RESTRICT,
  code          TEXT NOT NULL,            -- snapshot
  name          TEXT NOT NULL,            -- snapshot
  unit          TEXT NOT NULL,            -- snapshot
  pricing_type  TEXT NOT NULL,            -- snapshot FREE|PAID
  unit_price_ex_vat NUMERIC(14,2) NOT NULL DEFAULT 0,  -- snapshot (หลังแปลงเป็นก่อน VAT)
  vat_applicable BOOLEAN NOT NULL DEFAULT true,
  requested_qty INT NOT NULL CHECK (requested_qty > 0),
  approved_qty  INT NULL CHECK (approved_qty >= 0),
  issued_qty    INT NOT NULL DEFAULT 0 CHECK (issued_qty >= 0),
  line_ex_vat   NUMERIC(14,2) NOT NULL DEFAULT 0,
  line_vat      NUMERIC(14,2) NOT NULL DEFAULT 0,
  CONSTRAINT mri_issued_le_approved CHECK (approved_qty IS NULL OR issued_qty <= approved_qty),
  UNIQUE (request_id, item_id)
);

-- 2) ประวัติอนุมัติ — เพิ่มได้อย่างเดียว
CREATE TABLE IF NOT EXISTS material_request_approvals (
  id          TEXT PRIMARY KEY,
  request_id  TEXT NOT NULL REFERENCES material_requests(id) ON DELETE RESTRICT,
  round       INT  NOT NULL,                      -- = material_requests.submit_round ตอนนั้น
  level       SMALLINT NOT NULL CHECK (level IN (1,2)),
  action      TEXT NOT NULL CHECK (action IN ('approve','reject','return')),
  by_user_id  TEXT NOT NULL,
  by_name     TEXT NOT NULL,                      -- snapshot
  note        TEXT NULL,
  qty_changes JSONB NULL,                         -- [{itemId, from, to}] เมื่อผู้อนุมัติลดจำนวน
  created_at  TIMESTAMP(3) NOT NULL DEFAULT now(),
  CONSTRAINT mra_note_required CHECK (action = 'approve' OR length(btrim(coalesce(note,''))) > 0)
);

-- 3) กำหนดสิทธิ์ตามหน้าที่ (Configurable) — ใช้กับ approver L1/L2 และ finance
CREATE TABLE IF NOT EXISTS material_role_assignments (
  id           TEXT PRIMARY KEY,
  role_key     TEXT NOT NULL CHECK (role_key IN ('approver_l1','approver_l2','finance')),
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  agency_id    TEXT NULL REFERENCES agencies(id),   -- NULL = ทุกเอเจนซี่
  project_id   TEXT NULL REFERENCES projects(id),   -- NULL = ทุกโครงการ
  is_active    BOOLEAN NOT NULL DEFAULT true,
  created_by   TEXT NOT NULL,
  created_at   TIMESTAMP(3) NOT NULL DEFAULT now(),
  deactivated_by TEXT NULL,
  deactivated_at TIMESTAMP(3) NULL
);
-- ไม่ลบแถว: ปิดด้วย is_active=false เพื่อให้ประวัติย้อนหลังยังตรวจได้

-- 4) การชำระเงิน — เพิ่มได้อย่างเดียว (คืนเงิน = แถวใหม่ที่ amount ติดลบ)
CREATE TABLE IF NOT EXISTS material_request_payments (
  id          TEXT PRIMARY KEY,
  request_id  TEXT NOT NULL REFERENCES material_requests(id) ON DELETE RESTRICT,
  kind        TEXT NOT NULL CHECK (kind IN ('payment','refund')),
  amount      NUMERIC(14,2) NOT NULL CHECK (amount <> 0),
  method      TEXT NULL,                 -- transfer|cash|other
  reference   TEXT NULL,
  paid_at     TIMESTAMP(3) NOT NULL,
  evidence_attachment_id TEXT NULL,
  note        TEXT NULL,
  idempotency_key TEXT NULL,
  recorded_by_id TEXT NOT NULL,
  recorded_by_name TEXT NOT NULL,
  created_at  TIMESTAMP(3) NOT NULL DEFAULT now(),
  CONSTRAINT mrp_sign CHECK ((kind='payment' AND amount > 0) OR (kind='refund' AND amount < 0))
);

-- 5) หัวรายการจ่ายของ (1 คำขอจ่ายได้หลายครั้ง) — ที่อ้างอิงกลับจากสมุดสต็อก
CREATE TABLE IF NOT EXISTS material_request_issues (
  id          TEXT PRIMARY KEY,
  request_id  TEXT NOT NULL REFERENCES material_requests(id) ON DELETE RESTRICT,
  location_id TEXT NOT NULL,
  lines       JSONB NOT NULL,            -- [{itemId, qty}] snapshot ของที่จ่ายรอบนี้
  idempotency_key TEXT NOT NULL,
  note        TEXT NULL,
  issued_by_id TEXT NOT NULL,
  issued_by_name TEXT NOT NULL,
  issued_at   TIMESTAMP(3) NOT NULL DEFAULT now()
);

-- 6) ค่าตั้งระบบ (แถวเดียวต่อ key)
CREATE TABLE IF NOT EXISTS material_settings (
  key         TEXT PRIMARY KEY,          -- vat_rate_default | require_payment_before_issue | ...
  value       TEXT NOT NULL,
  updated_by  TEXT NULL,
  updated_at  TIMESTAMP(3) NOT NULL DEFAULT now()
);

-- 7) รอบซิงก์กับ Booking
CREATE TABLE IF NOT EXISTS booking_sync_runs (
  id          TEXT PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('projects','agency_users')),
  started_at  TIMESTAMP(3) NOT NULL DEFAULT now(),
  finished_at TIMESTAMP(3) NULL,
  status      TEXT NOT NULL DEFAULT 'running',   -- running|ok|failed
  fetched INT NOT NULL DEFAULT 0, created INT NOT NULL DEFAULT 0, updated INT NOT NULL DEFAULT 0,
  deactivated INT NOT NULL DEFAULT 0, unmatched INT NOT NULL DEFAULT 0,
  detail      JSONB NULL,                        -- รายการที่จับคู่ไม่ได้ (ไม่มีรหัสผ่าน/ข้อมูลลูกค้า)
  error       TEXT NULL
);

-- 8) กัน SSO ticket ถูกใช้ซ้ำ
CREATE TABLE IF NOT EXISTS booking_sso_jti (
  jti         TEXT PRIMARY KEY,
  expires_at  TIMESTAMP(3) NOT NULL,
  used_at     TIMESTAMP(3) NOT NULL DEFAULT now()
);
```

### 4.4 ดัชนีและข้อจำกัดเพิ่ม

```sql
-- หนึ่งคลังต่อหนึ่งโครงการ (เฉพาะคลังที่ผูกแล้ว)
CREATE UNIQUE INDEX IF NOT EXISTS ux_stock_locations_project
  ON stock_locations(project_id) WHERE project_id IS NOT NULL;

-- กันส่งคำขอซ้ำ: คีย์เดียวกันในเอเจนซี่เดียวกันได้คำขอเดียว
CREATE UNIQUE INDEX IF NOT EXISTS ux_mr_idem
  ON material_requests(agency_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

-- กันจ่ายซ้ำ / บันทึกการชำระซ้ำ
CREATE UNIQUE INDEX IF NOT EXISTS ux_mri_issue_idem   ON material_request_issues(request_id, idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS ux_mrp_idem         ON material_request_payments(request_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_mri_request  ON material_request_items(request_id);
CREATE INDEX IF NOT EXISTS ix_mra_request  ON material_request_approvals(request_id, round, level);
CREATE INDEX IF NOT EXISTS ix_mrp_request  ON material_request_payments(request_id);
CREATE INDEX IF NOT EXISTS ix_mrole_lookup ON material_role_assignments(role_key, is_active, agency_id, project_id);
CREATE INDEX IF NOT EXISTS ix_mr_project   ON material_requests(project_id);
CREATE INDEX IF NOT EXISTS ix_users_agency ON users(agency_id);
```

**ตัวป้องกันการแก้ย้อนหลัง** (เฉพาะตารางใหม่): trigger ที่ปฏิเสธ `UPDATE` และ `DELETE` บน `material_request_approvals`, `material_request_payments`, `material_request_issues`

**ข้อจำกัดบนตารางเดิมที่เสนอแต่ยังไม่ใส่จนกว่าจะตรวจข้อมูลจริง:** `CHECK (qty >= 0)` บน `stock_balances` · trigger กัน `UPDATE/DELETE` บน `stock_transactions` — ต้อง query ข้อมูล Production (อ่านอย่างเดียว) ว่าไม่มีแถวผิดเงื่อนไขและไม่มีโค้ดที่ลบ/แก้แถวสมุดสต็อกก่อน (หัวข้อ 14.3)

### 4.5 ข้อมูลเดิมที่ต้องย้าย

- **ไม่ย้าย** คำขอ `flow_version = 1` — ใช้ JSON `items` ต่อไปจนจบ ไม่แก้
- Backfill เดียวที่ทำ: ตั้ง `stock_locations.project_id` ของคลังที่ผูกโครงการตามชื่อ (`stock_locations.project` เป็นข้อความ) ให้ **เป็นขั้นตอนที่คนตรวจรายการก่อนเขียน** (dry-run ออกรายงานจับคู่ → คุณยืนยัน → ค่อยเขียน) ไม่เดาชื่อ

---

## 5. RBAC — Internal / External

### 5.1 ผู้กระทำ (Principal)

| กลุ่ม | ใคร | ที่มา |
|---|---|---|
| **External** | เอเจนซี่ผู้ยื่นคำขอ | `users.role = agency_user` + `users.agency_id` |
| **Internal** | Agency Manager (L1) | ได้จาก `AgencyAssignment` ของเอเจนซี่นั้น และ/หรือ `Employee.position = agency_support_manager` และ/หรือแถว `material_role_assignments(approver_l1)` |
| Internal | Marketing Manager (L2) | `material_role_assignments(approver_l2)` — จัดการจากหน้า Admin |
| Internal | Warehouse (เตรียม/จ่ายของ) | กติกาเดิม `inventoryCan.postTransaction` (manager + Agency Support) — ไม่สร้างรายชื่อที่สอง |
| Internal | Finance | `material_role_assignments(finance)` |
| Internal | Admin | `manager` / `super_admin` / `admin` — ตั้งค่าและจัดการสิทธิ์ ไม่ถือสิทธิ์อนุมัติโดยอัตโนมัติ |

กฎ: บัญชีภายนอก**ไม่มีวัน**ได้บทบาทภายใน และพนักงานไม่ใช้ช่องทาง SSO ของเอเจนซี่

### 5.2 เมทริกซ์สิทธิ์

| การกระทำ | External (เจ้าของคำขอ) | L1 | L2 | Warehouse | Finance | Admin |
|---|:--:|:--:|:--:|:--:|:--:|:--:|
| ดู catalog (เฉพาะ `agency_visible`, สถานะ 3 ค่า) | ✔ | — | — | — | — | — |
| สร้าง/แก้ draft ของ Agency ตัวเอง | ✔ | — | — | — | — | — |
| ส่งคำขอ / ยกเลิกก่อนอนุมัติ | ✔ | — | — | — | — | ✔ (แทน) |
| แก้และส่งซ้ำหลังถูกส่งกลับ | ✔ | — | — | — | — | — |
| อนุมัติ/ปฏิเสธ/ส่งกลับ ระดับ 1 | ✘ | ✔ (เอเจนซี่ที่รับผิดชอบ) | ✘ | ✘ | ✘ | ✘ |
| อนุมัติ/ปฏิเสธ/ส่งกลับ ระดับ 2 + อนุมัติค่าใช้จ่าย | ✘ | ✘ | ✔ | ✘ | ✘ | ✘ |
| เตรียม / พร้อมรับ / จ่ายของ | ✘ | ✘ | ✘ | ✔ | ✘ | ✘ |
| บันทึกการชำระ/คืนเงิน | ✘ | ✘ | ✘ | ✘ | ✔ | ✘ |
| ยืนยันรับของ | ✔ | — | — | — | — | — |
| ดูคำขอ | ของ Agency ตัวเอง | เอเจนซี่ที่รับผิดชอบ | ทั้งหมด | ที่ถึงขั้นเตรียมขึ้นไป | ที่เป็น Paid | ทั้งหมด |
| ตั้งค่า approver / finance / VAT / `agency_visible` / คลัง↔โครงการ | ✘ | ✘ | ✘ | ✘ | ✘ | ✔ |
| ดู Audit / Dashboard / รายงาน | ✘ | ของตัวเอง | ✔ | ที่เกี่ยวข้อง | ที่เป็น Paid | ✔ |

กฎข้ามบทบาท (บังคับที่เซิร์ฟเวอร์ทุกครั้ง):
- ผู้ยื่นคำขอ ≠ ผู้อนุมัติของคำขอนั้น
- คนเดียวกันอนุมัติ L1 และ L2 ของ **รอบเดียวกัน** ไม่ได้
- ผู้จ่ายของ ≠ ผู้อนุมัติ L2 ของคำขอนั้น (แยกหน้าที่) — *สมมติฐาน 13.7*
- ผู้บันทึกชำระ ≠ ผู้อนุมัติ L2 ของคำขอนั้น — *สมมติฐาน 13.7*

### 5.3 การบังคับสามชั้น

```
ชั้น 1  Frontend   route guard + ซ่อนเมนู (เพื่อ UX เท่านั้น ไม่นับเป็นความปลอดภัย)
ชั้น 2  Backend    ExternalAccessGuard (Default Deny) + guard ตามบทบาท + scope ตาม Agency
ชั้น 3  API/ข้อมูล  ทุก query ของ portal ใส่ agency_id จากบัญชีที่ล็อกอิน — ไม่รับ agencyId จาก client
```

**ExternalAccessGuard (Default Deny)** — global guard ใน Agency Care
1. อ่านผู้ใช้จาก token แล้ว **ตรวจซ้ำจากฐานข้อมูล** (role, is_active, agency_id) ไม่เชื่อค่าใน token อย่างเดียว
2. ถ้า `role = agency_user` → อนุญาตเฉพาะ handler ที่มี `@ExternalAllowed()` หรือ path ใต้ `/api/agency-portal/v1/**` และ `/api/auth/**` ที่จำเป็น นอกนั้น **403**
3. ถ้า `role ≠ agency_user` → ปฏิเสธ `/api/agency-portal/v1/**`
4. Realtime/WebSocket: ไม่ส่งเหตุการณ์รวมให้บัญชีภายนอก (ตัดช่อง `emitChange` ที่ broadcast ทั้งระบบ) หรือส่งเฉพาะห้องของ Agency ตัวเอง
5. Response ของ portal ใช้ DTO เฉพาะ (allowlist ฟิลด์) ไม่คืน entity ดิบ ไม่คืนจำนวนคงเหลือจริง ไม่คืนชื่อคลัง

**ชุดทดสอบที่ยืนยัน Default Deny** (ต้องผ่านก่อนเปิดบัญชีภายนอก): ทดสอบอัตโนมัติที่ **ไล่รายการ route ทั้งหมดของแอปจริง** แล้วเรียกด้วย token ของ `agency_user` — ทุก route ที่ไม่ได้ประกาศ `@ExternalAllowed` ต้องตอบ 403 · route ใหม่ที่ถูกเพิ่มภายหลังจึงปิดไว้เองโดยอัตโนมัติ

### 5.4 SSO จาก Booking (ทาง B)

```mermaid
sequenceDiagram
  participant U as เอเจนซี่ (เบราว์เซอร์)
  participant B as Booking
  participant A as Agency Care
  U->>B: กด "Marketing Materials" (ล็อกอิน Booking อยู่แล้ว)
  B->>B: ตรวจ isAgency, agencyCode, สถานะบัญชี
  B-->>U: ticket (JWT ES256, iss=booking, aud=agency-care, sub=username, agencyCode, jti, exp<=60s)
  U->>A: POST /api/auth/sso/booking/exchange { ticket }
  A->>A: ตรวจลายเซ็น (public key ที่ตั้งไว้), iss/aud/exp, jti ไม่เคยใช้ (booking_sso_jti)
  A->>A: หา users ที่ booking_user_id = sub, is_active, agency_id ตรง agencyCode — ไม่สร้างบัญชีเอง
  A-->>U: token ของ Agency Care (role=agency_user) ด้วยกลไกเดิมของระบบ
  U->>A: เรียก /api/agency-portal/v1/*
```

- ticket ออกโดย Booking เมื่อผู้ใช้กดเท่านั้น · อายุ ≤ 60 วินาที · ใช้ได้ครั้งเดียว
- Agency Care **ไม่ auto-provision** บัญชีจาก ticket — บัญชีต้องมาจากรอบซิงก์ที่จับคู่ `Agency.code` ได้แล้วเท่านั้น (กันสร้างข้อมูลซ้ำและกันบัญชีหลุด)
- บัญชีภายนอก**ไม่มีรหัสผ่านใน Agency Care** (login ด้วยรหัสผ่านถูกปิดสำหรับ `booking_user_id IS NOT NULL`) เข้าได้ทาง SSO ทางเดียว
- ปิดบัญชีใน Booking → ซิงก์ตั้ง `users.is_active = false` ในรอบถัดไป และ guard ตรวจ `is_active` จากฐานข้อมูลทุกคำขอ

---

## 6. API ระหว่าง Booking กับ Agency Care

กติกาทั่วไป: HTTPS · JSON UTF-8 · เวลาเป็น ISO-8601 UTC · เลขเวอร์ชันใน path (`/v1`) · ข้อผิดพลาดรูปแบบเดียวกัน (6.5) · ไม่ส่งรหัสผ่าน ไม่ส่งข้อมูลลูกค้า

### 6.1 Booking → (Agency Care ดึง) — อ่านอย่างเดียว

ใช้ Integration API v1 เดิมของ Booking (API key `bk_live_…` ใน Authorization: Bearer, rate limit 600/นาที/key)

#### `GET /api/integration/v1/projects` (มีอยู่แล้ว)
เพิ่มฟิลด์ที่ Agency Care ต้องใช้ (เพิ่มอย่างเดียว ไม่เปลี่ยนฟิลด์เดิม): `id`, `code`, `name`, `status`, `updatedAt`
scope: `read:projects` (เดิม)

#### `GET /api/integration/v1/agency-users` (ใหม่)
scope: **`read:agency-users`** (ใหม่ — ไม่รวมใน key เดิมโดยอัตโนมัติ ต้องออก key ใหม่หรือเพิ่ม scope โดยแอดมิน)

Query: `updatedSince` (ISO-8601, ไม่บังคับ) · `page` (เริ่ม 1) · `limit` (≤ 200)

```json
{
  "ok": true, "page": 1, "limit": 200, "total": 41,
  "data": [
    {
      "userId": "agency_abc",
      "name": "ชื่อที่แสดง",
      "agencyCode": "AG-0123",
      "active": true,
      "updatedAt": "2026-12-10T08:00:00Z",
      "projects": [ { "code": "LOVEIT", "name": "Project LOVEIT", "status": "active" } ]
    }
  ]
}
```

ส่งเฉพาะ `isAgency = true` ที่ผูก `agencyCode` แล้ว · `projects` = โครงการที่ `AgencyPermission` อนุญาต (`status` ใช้งานอยู่) · **ไม่ส่ง** passwordHash, อีเมล, เบอร์, ข้อมูลลูกค้า, ใบเสนอราคา

#### `GET /api/integration/v1/agency-users/{userId}` (ใหม่)
คืนรูปแบบเดียวกับหนึ่งรายการข้างต้น · 404 ถ้าไม่ใช่บัญชีเอเจนซี่ที่ผูกแล้ว (ไม่เปิดเผยบัญชีพนักงาน)

**ที่ขอมา 4 endpoint เดิม** (`/agencies`, `/agencies/:id`, `/agencies/:id/projects`, `/users/:id`): ไม่ทำตามตัวอักษร เพราะ Booking ไม่มีข้อมูล Agency (ตามที่คุณอนุมัติข้อ 1) — ใช้ `agency-users` แทน และข้อมูล Agency อ่านจาก Agency Care

### 6.2 Booking: SSO ticket (ใหม่)

`POST /api/sso/agency-care/ticket` — ใช้ **JWT เข้าสู่ระบบ Booking ปกติ** (ไม่ใช้ API key) · ต้อง `isAgency = true` และมี `agencyCode`
ตอบ `{ "ticket": "<jwt>", "expiresAt": "..." , "redirectUrl": "https://<agency-care>/agency-portal/sso#ticket=..." }` (ticket อยู่ใน fragment ไม่เข้า log/Referer)
ข้อผิดพลาด: 401 ไม่ได้ล็อกอิน · 403 ไม่ใช่เอเจนซี่/ยังไม่ผูก `agencyCode` · 429 เรียกถี่เกิน (จำกัดต่อบัญชี)
ลงชื่อด้วยคีย์ส่วนตัวใน Secret Manager ของ Booking · Agency Care เก็บเฉพาะ public key

### 6.3 Agency Care: รับ SSO

`POST /api/auth/sso/booking/exchange` body `{ "ticket": "<jwt>" }` → 200 `{ accessToken, expiresIn, user: { id, name, agencyId, agencyName, role:"agency_user" } }` ตามกลไก token เดิมของระบบ
401 ticket ไม่ถูกต้อง/หมดอายุ/ใช้ซ้ำ · 403 บัญชีไม่ผูก/ปิดใช้งาน

### 6.4 การซิงก์ (ใน Agency Care)

| งาน | ความถี่ | ทำอะไร |
|---|---|---|
| `projects` | ทุก 15 นาที + ปุ่มสั่งเอง | upsert `projects.booking_code` ตาม `code` — **จับคู่กับโครงการเดิมของ Agency Care ได้เฉพาะเมื่อแอดมินยืนยัน** (รอบแรก dry-run ออกรายงาน) ไม่สร้างโครงการซ้ำ |
| `agency_users` | ทุก 15 นาที + ปุ่มสั่งเอง | จับคู่ `agencyCode` → `agencies.code` → upsert `users` (role `agency_user`, `booking_user_id`, `agency_id`) · จับคู่ไม่ได้ → นับ `unmatched` และเก็บใน `detail` · `active=false` → `is_active=false` |

ทุกรอบบันทึกใน `booking_sync_runs` · รอบล้ม = แจ้งแอดมิน ไม่กระทบคำขอที่มีอยู่ · ซิงก์เป็น idempotent (รันซ้ำได้ผลเดิม) · มีหน้า Admin ดูรายการ `unmatched` และผูกด้วยมือ

### 6.5 รูปแบบข้อผิดพลาด (ทั้งสองระบบ)

```json
{ "ok": false, "error": { "code": "STOCK_INSUFFICIENT", "message": "ข้อความที่มนุษย์อ่านได้", "details": {} }, "requestId": "..." }
```

รหัส HTTP: 400 ข้อมูลไม่ถูกต้อง · 401 ไม่ได้ยืนยันตัวตน · 403 ไม่มีสิทธิ์ · 404 ไม่พบ (รวมกรณีไม่มีสิทธิ์ดูของเอเจนซี่อื่น — ไม่เปิดเผยว่ามีอยู่) · 409 ขัดแย้ง (สถานะไม่ถูกต้อง, คีย์ซ้ำคนละเนื้อหา, ของไม่พอ) · 422 ผิดกติกาธุรกิจ · 429 เรียกถี่ · 5xx ภายใน

### 6.6 Versioning และการเปลี่ยนแปลง

- Booking: `/api/integration/v1` เดิม — เพิ่มฟิลด์/endpoint ได้ ห้ามลบหรือเปลี่ยนความหมาย การเปลี่ยนแบบไม่เข้ากันต้องเป็น `/v2`
- Agency Care: `/api/agency-portal/v1` ใหม่ · endpoint เดิมของระบบไม่ได้รับเลขเวอร์ชันและไม่ถูกเปลี่ยน
- เอกสาร OpenAPI ของส่วนใหม่เก็บใน repo และตรวจใน CI ว่าไม่มีฟิลด์ที่ถูกลบ

---

## 7. API ของ Agency Care

### 7.1 Agency Portal (`agency_user` เท่านั้น) — `/api/agency-portal/v1`

| Method | Path | หมายเหตุ |
|---|---|---|
| GET | `/materials?category=&q=&page=` | เฉพาะ `agency_visible = true` · ฟิลด์: id, code, name, category, unit, imageUrl, pricingType, unitPrice (ตามที่เปิดเผย), `availability` = `available`/`low`/`out`, `maxPerRequest` — **ไม่มี** qty จริง/คลัง |
| GET | `/materials/{id}` | |
| GET | `/projects` | โครงการที่ Agency นี้มีสิทธิ์ (จากซิงก์) |
| GET | `/requisitions?stage=&page=` | เฉพาะของ Agency ตัวเอง |
| POST | `/requisitions` | `Idempotency-Key` **บังคับ** · สร้างเป็น draft · ไม่รับราคา/ยอดรวม/agencyId |
| GET | `/requisitions/{id}` | รวม timeline อนุมัติ + สถานะจ่ายของ + ยอดเงิน |
| PATCH | `/requisitions/{id}` | เฉพาะ `draft` / `revision_requested` |
| POST | `/requisitions/{id}/submit` | → `pending_l1` · ตรวจโครงการอยู่ในสิทธิ์ · คำนวณและ snapshot ราคา/VAT · เพิ่ม `submit_round` |
| POST | `/requisitions/{id}/cancel` | ก่อน `preparing` เท่านั้น |
| POST | `/requisitions/{id}/receive` | ยืนยันรับ (จ่ายครบหรือบางส่วน) → `completed` เมื่อครบ |
| POST | `/requisitions/{id}/copy` | สร้าง draft ใหม่จากคำขอที่ถูกปฏิเสธ |

ตัวอย่างสร้างคำขอ:
```http
POST /api/agency-portal/v1/requisitions
Idempotency-Key: 6f1c0e7a-...      # คีย์เดียว + เนื้อหาเดียว = ผลเดียว (ส่งซ้ำได้ผลเดิม) · คีย์เดียวคนละเนื้อหา = 409
{
  "projectCode": "LOVEIT",
  "fulfilmentMethod": "DELIVERY",
  "deliveryAddress": "…",
  "neededBy": "2026-12-20",
  "purpose": "งานออกบูธ",
  "note": "",
  "items": [ { "materialId": "…", "qty": 50 } ]
}
```
ผลลัพธ์คืน `requestNo` (`MR-YYYYMMDD-NN` รูปแบบเดิม) และยอดที่เซิร์ฟเวอร์คำนวณ

### 7.2 พนักงาน — ต่อยอด `/api/material-requests` (เฉพาะ `flow_version = 2`)

| Method | Path | ผู้ทำ | ผล |
|---|---|---|---|
| GET | `/inbox?level=1\|2` | L1/L2 | คำขอที่รออนุมัติของฉัน |
| POST | `/{id}/approve` | L1/L2 (ระบบดูระดับจากสถานะ) | L1 → `pending_l2` · L2 → `approved` + จองสต็อก |
| POST | `/{id}/reject` | L1/L2 | `rejected` · `reason` บังคับ |
| POST | `/{id}/return` | L1/L2 | `revision_requested` · `note` บังคับ |
| POST | `/{id}/prepare` | Warehouse | `approved` → `preparing` |
| POST | `/{id}/ready` | Warehouse | → `ready` |
| POST | `/{id}/issue` | Warehouse | `Idempotency-Key` บังคับ · จำนวนที่จ่ายจริงรายบรรทัด · → `partially_issued`/`issued` |
| POST | `/{id}/payments` | Finance | บันทึกชำระ/คืนเงิน · `Idempotency-Key` |
| GET | `/dashboard`, `/reports/{name}?format=xlsx` | ตามสิทธิ์ | |

### 7.3 Admin

| Method | Path | ใช้ทำ |
|---|---|---|
| GET/POST/DELETE(=ปิดใช้) | `/api/material-requests/admin/role-assignments` | จัดการ approver L1/L2 และ finance |
| GET/PUT | `/api/material-requests/admin/settings` | VAT เริ่มต้น, บังคับชำระก่อนจ่าย |
| PUT | `/api/posm/items/{id}/agency-visibility` | เปิด/ปิดให้เอเจนซี่เห็น + ราคา + เพดาน |
| PUT | `/api/stock-locations/{id}/project` | ผูกคลังกับโครงการ (ปฏิเสธถ้าโครงการมีคลังอยู่แล้ว) |
| GET/POST | `/api/booking-sync/*` | ดูผลซิงก์ รายการ unmatched ผูกด้วยมือ สั่งรันทันที |

ทุกคำขอเขียนผ่าน guard บทบาท + บันทึก audit (หัวข้อ 11)

---

## 8. Approval Workflow 2 ระดับ

### 8.1 สถานะ (flow_version = 2)

`draft` → `pending_l1` → `pending_l2` → `approved` → `preparing` → `ready` → `partially_issued` → `issued` → `completed`
และ `revision_requested` (ส่งกลับ) · `rejected` · `cancelled`

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> pending_l1: submit
  revision_requested --> pending_l1: แก้แล้วส่งซ้ำ (round+1)
  pending_l1 --> pending_l2: L1 approve
  pending_l1 --> revision_requested: L1 return
  pending_l1 --> rejected: L1 reject
  pending_l2 --> approved: L2 approve (จองสต็อก)
  pending_l2 --> revision_requested: L2 return
  pending_l2 --> rejected: L2 reject
  approved --> preparing: prepare
  preparing --> ready: ready
  ready --> partially_issued: issue (ไม่ครบ)
  ready --> issued: issue (ครบ)
  approved --> partially_issued: issue (ข้าม prepare ได้)
  partially_issued --> issued: issue ที่เหลือ
  issued --> completed: เอเจนซี่ยืนยันรับ
  draft --> cancelled
  pending_l1 --> cancelled
  pending_l2 --> cancelled
  revision_requested --> cancelled
  approved --> cancelled: คืนยอดจอง
  preparing --> cancelled: คืนยอดจอง
  rejected --> [*]
  cancelled --> [*]
  completed --> [*]
```

### 8.2 ตารางการเปลี่ยนสถานะ

| จาก | การกระทำ | ผู้ทำ | เงื่อนไขที่เซิร์ฟเวอร์ตรวจ | ผลข้างเคียง |
|---|---|---|---|---|
| draft / revision_requested | submit | ผู้ยื่น | มีรายการ ≥ 1 · ทุกรายการ `agency_visible` และตรงชนิด Free/Paid · จำนวน ≤ `max_per_request` · โครงการอยู่ในสิทธิ์เอเจนซี่ · โครงการมีคลังผูกอยู่ | `submit_round`+1 · snapshot ราคา/VAT · แจ้ง L1 |
| pending_l1 | approve | L1 | ผู้อนุมัติอยู่ในรายชื่อ L1 ของเอเจนซี่นี้ · ไม่ใช่ผู้ยื่น | บันทึก approval · แจ้ง L2 |
| pending_l2 | approve | L2 | อยู่ในรายชื่อ L2 · ไม่ใช่คนที่อนุมัติ L1 ในรอบนี้ · ไม่ใช่ผู้ยื่น · **ของพอ** (9.2) | ปรับ `approved_qty` (ลดได้ ห้ามเพิ่มเกิน `requested_qty`) · คำนวณยอดใหม่ · จอง |
| pending_l1/l2 | reject | L1/L2 | `reason` ไม่ว่าง | ปิดคำขอ · แจ้งเอเจนซี่ · เอเจนซี่ `copy` เป็น draft ใหม่ได้ |
| pending_l1/l2 | return | L1/L2 | `note` ไม่ว่าง | → `revision_requested` · แจ้งเอเจนซี่ · ประวัติรอบเดิมคงอยู่ |
| approved/preparing | cancel | ผู้ยื่น (ก่อน preparing), Admin | | คืนยอดจองที่ยังไม่ได้จ่าย |
| approved→ready | prepare/ready | Warehouse | | แจ้งเอเจนซี่ |
| ready/approved/partially_issued | issue | Warehouse | 9.3 | ตัดสต็อก · อัปเดต `issued_qty` |
| issued | receive | ผู้ยื่น | | `completed` · `received_at` |

### 8.3 กติกาเรื่องส่งกลับและปฏิเสธ

- **ส่งกลับ (return)** = ให้แก้แล้วส่งใหม่ · คำขอเดิมเลขเดิม · แต่ละการส่งคือ "รอบ" ใหม่ (`submit_round`) · ประวัติทุกรอบเก็บไว้ ไม่ถูกทับ · ส่งซ้ำแล้วเริ่มที่ **L1 ใหม่เสมอ** (*สมมติฐาน 13.3*)
- **ปฏิเสธ (reject)** = สิ้นสุด · ไม่แก้และส่งซ้ำ · ใช้ `copy` สร้างคำขอใหม่ (ต่างจากระบบเดิมที่ rejected แก้ส่งซ้ำได้ — ใช้เฉพาะ `flow_version = 2`)
- ผู้อนุมัติ**ลดจำนวน**ได้ (L2) พร้อมเหตุผล บันทึกใน `qty_changes` · เอเจนซี่เห็นเปลี่ยนแปลงใน timeline

### 8.4 ใครคือ L1/L2 ของคำขอหนึ่ง

- **L2**: ผู้ใช้ที่มีแถว `approver_l2` ใช้งานอยู่ (ทั่วไป หรือเฉพาะ `project_id` ที่ตรงกับคำขอ — แถวเฉพาะโครงการมาก่อนแถวทั่วไป)
- **L1** ของเอเจนซี่ A: ถ้ามีแถว `approver_l1` ที่ระบุ `agency_id = A` ใช้ชุดนั้น · ถ้าไม่มี ใช้ผู้ที่มี `AgencyAssignment` ใช้งานของ A ที่ตำแหน่งเป็น `agency_support_manager` · ถ้ายังไม่มี ใช้ `agency_support_manager` ที่ใช้งานทั้งหมดเป็นผู้สำรอง (*สมมติฐาน 13.4*) · ถ้าไม่มีเลย คำขอเข้าคิวแจ้ง Admin ไม่ค้างเงียบ
- "คนใดคนหนึ่งในชุด" อนุมัติได้ (any-of) ไม่ต้องครบทุกคน (*สมมติฐาน 13.5*)
- เปลี่ยนผู้อนุมัติ = แก้แถวในหน้า Admin ไม่ใช่แก้โค้ด · ผลมีกับคำขอที่ยังค้าง (ระบบคำนวณผู้อนุมัติ ณ เวลาที่กด ไม่ฝังชื่อไว้ในคำขอ) · ประวัติที่อนุมัติไปแล้วไม่เปลี่ยน

---

## 9. Stock: การจอง การตัด และกันเบิกซ้ำ

### 9.1 หลักการ

- คลังของคำขอ = คลังที่ผูกกับโครงการ (`stock_locations.project_id`) ล็อกลงใน `material_requests.location_id` ตอนอนุมัติ L2
- **ไม่เก็บยอดจองเป็นคอลัมน์** — จองคำนวณสด: `reserved(item, location) = Σ (approved_qty − issued_qty)` ของคำขอที่ `stage ∈ {approved, preparing, ready, partially_issued}` ที่ใช้คลังนั้น · `free = on_hand − reserved` (ตรงกับแนวคิดเดิมของระบบ จึงไม่มีสองแหล่งความจริง)
- การตัดสต็อกจริงเกิดเฉพาะตอน **issue** ผ่านสมุดสต็อกเดิม (`stock_transactions`, `type = 'issue'`/`distribution`, `ref_type = 'mr_issue'`, `ref_id = material_request_issues.id`) — ไม่เขียนยอดตรง ไม่มีทางลัด

### 9.2 อนุมัติ L2 (จอง)

ในหนึ่ง DB transaction:
1. `pg_advisory_xact_lock(hashtext('material_request_approval'))` (ล็อกเดิมของระบบ — การอนุมัติและการจ่ายเข้าคิวกัน)
2. อ่านคำขอ `FOR UPDATE` · ตรวจ `stage = 'pending_l2'` (การเปลี่ยนสถานะทำด้วย `UPDATE … WHERE stage = 'pending_l2'` และตรวจจำนวนแถวที่โดน — ถ้า 0 = มีคนทำไปแล้ว → 409)
3. อ่าน `stock_balances` ของทุกรายการ `FOR UPDATE` เรียงตาม `item_id` (กัน deadlock)
4. `free ≥ approved_qty` ทุกบรรทัด ไม่งั้น 409 `STOCK_INSUFFICIENT` พร้อมรายการที่ไม่พอ — ไม่อนุมัติเกินสต็อก
5. เขียน approval + เปลี่ยนสถานะ + ยอดเงิน

### 9.3 จ่ายของ (issue) — จุดที่กันเบิกซ้ำ

ในหนึ่ง DB transaction:
1. ตรวจ `Idempotency-Key` — ถ้ามี `material_request_issues(request_id, idempotency_key)` อยู่แล้ว **คืนผลของรอบนั้น ไม่ทำซ้ำ** (ชน unique index ได้ผลเดียวกัน แม้ยิงพร้อมกัน)
2. advisory lock เดิม + `SELECT … FOR UPDATE` คำขอ · ตรวจ `stage ∈ {approved, preparing, ready, partially_issued}`
3. ถ้าเป็น Paid และตั้ง `require_payment_before_issue` → ต้อง `payment_status = 'PAID'` (*สมมติฐาน 13.2*)
4. ตรวจรายบรรทัด: `0 < qty ≤ approved_qty − issued_qty` (**ไม่จ่ายเกินที่อนุมัติ**)
5. ล็อก `stock_balances` ของรายการเหล่านั้น `FOR UPDATE` · ตรวจ `balance ≥ qty` (**ไม่ตัดจนติดลบ**)
6. เขียนสมุดสต็อก (`qty_delta` ติดลบ, `balance_after`) + อัปเดต `stock_balances` + `issued_qty` + แถว `material_request_issues` + `stock_distributions` (พร้อมหลักฐานตามกติกาเดิม)
7. สถานะ → `partially_issued` หรือ `issued` ถ้า `issued_qty = approved_qty` ทุกบรรทัด
8. ล้มที่ขั้นใด = rollback ทั้งหมด ไม่มีสถานะครึ่งทาง

### 9.4 ชั้นป้องกัน (ซ้อนกันหลายชั้น)

| ความเสี่ยง | ชั้นป้องกัน |
|---|---|
| ยิง API ซ้ำ/รีไฟร์ | `Idempotency-Key` + unique index ระดับฐานข้อมูล |
| สองคนกดพร้อมกัน | advisory lock + `FOR UPDATE` + `UPDATE … WHERE stage = …` ตรวจจำนวนแถว |
| จ่ายเกินที่อนุมัติ | `CHECK (issued_qty <= approved_qty)` ในฐานข้อมูล + ตรวจในโค้ด |
| สต็อกติดลบ | ตรวจ `balance ≥ qty` ใต้ล็อก + (เสนอ) `CHECK (qty >= 0)` บน `stock_balances` เมื่อตรวจข้อมูลจริงแล้ว |
| อนุมัติเกินของที่มี | ตรวจ `free` ใต้ล็อกตอน L2 |
| เขียนสมุดสต็อกทางลัด | endpoint ของคำขอเรียกบริการสต็อกกลางเท่านั้น · ปิดช่อง `POST /inventory/transactions` ไม่ให้รับ `refType = mr_issue` และ `type = distribution` จากภายนอก (ช่องโหว่ S6 ใน audit) |
| ยกเลิกแล้วของจองค้าง | ยอดจองคำนวณสดจากสถานะ จึงคืนเองเมื่อสถานะออกจากกลุ่มที่จอง |
| แก้ยอดคงเหลือตรง | การแก้ไขสินค้าที่เขียน `stock_qty` ตรงโดยไม่ลงสมุด (S7) ต้องแก้ให้ลงสมุดก่อนเปิดใช้ |

---

## 10. ราคา VAT และการชำระเงิน

### 10.1 การคำนวณ (ทำที่เซิร์ฟเวอร์เท่านั้น ตอน submit และคำนวณใหม่ตอน L2 ปรับจำนวน)

ให้ `r` = อัตรา VAT (จาก `material_settings.vat_rate_default`, ค่าเริ่มต้น 7.00) snapshot ลง `material_requests.vat_rate`

ต่อบรรทัด:
- ราคาต่อหน่วยก่อน VAT `u_ex` = `unit_price` ถ้า `price_includes_vat = false` · = `round(unit_price / (1 + r/100), 2)` ถ้ารวม VAT
- `line_ex = round(u_ex × qty, 2)` ใช้ `qty` = `approved_qty` (หรือ `requested_qty` ก่อนอนุมัติ)
- `line_vat = vat_applicable ? round(line_ex × r/100, 2) : 0`

รวม: `subtotal_ex_vat = Σ line_ex` · `vat_amount = Σ line_vat` · `grand_total = subtotal_ex_vat + vat_amount`
ปัดเศษทศนิยม 2 ตำแหน่งแบบ half-up · คำขอ Free = 0 ทุกยอด · คำนวณด้วย decimal (ไม่ใช้ float)

### 10.2 สถานะการชำระ

`NA` (Free) · `UNPAID` · `PARTIAL` · `PAID` · `REFUNDED` — คำนวณจากผลรวม `material_request_payments` เทียบ `grand_total` ไม่ให้ผู้ใช้ตั้งสถานะตรง
- Finance บันทึก `payment` (บวก) / `refund` (ลบ) พร้อมวันที่ วิธี อ้างอิง หลักฐานแนบ · ไม่ให้รวมเกิน `grand_total` (409)
- Marketing Manager อนุมัติค่าใช้จ่ายที่ขั้น L2 (ยอด Paid อยู่ในหน้าอนุมัติ)
- ไม่ออกใบกำกับภาษี/ใบแจ้งหนี้/ใบเสร็จ — ส่งออกเป็นรายงาน Excel สำหรับการเงินเท่านั้น

---

## 11. ประวัติและ Audit

| ต้องตรวจย้อนหลังได้ | อยู่ที่ | คุณสมบัติ |
|---|---|---|
| ใครส่ง/แก้/ยกเลิกคำขอ | `AuditLog` กลาง + `material_request_approvals` (ส่ง = round) | เขียนใน transaction เดียวกับงานหลัก |
| การอนุมัติ ปฏิเสธ ส่งกลับ ทุกรอบ | `material_request_approvals` | เพิ่มได้อย่างเดียว (trigger) · ชื่อผู้ทำเป็น snapshot · ต้องมีเหตุผลเมื่อไม่อนุมัติ (CHECK) |
| การเปลี่ยนจำนวนโดยผู้อนุมัติ | `qty_changes` ในแถวอนุมัติ | |
| การตัดสต็อก | `stock_transactions` (ledger เดิม) + `material_request_issues` | ledger ไม่แก้ย้อน · `ref_type/ref_id` ชี้กลับถึงคำขอและการจ่าย |
| การเงิน | `material_request_payments` | เพิ่มได้อย่างเดียว · คืนเงินเป็นแถวใหม่ |
| การเปลี่ยนสิทธิ์ผู้อนุมัติ | `material_role_assignments` + `AuditLog` | ปิดแทนลบ · เก็บผู้เปิด/ปิดและเวลา |
| การตั้งค่า (VAT ฯลฯ) | `AuditLog` | ค่าเดิม → ค่าใหม่ |
| การซิงก์และ SSO | `booking_sync_runs`, `booking_sso_jti`, `AuditLog` (การแลก ticket) | |

หน้า Timeline ของคำขอรวมทุกอย่างข้างต้นเรียงตามเวลาเป็นหน้าเดียว ใช้ทั้งฝั่งเอเจนซี่ (ตัดข้อมูลภายใน) และฝั่งพนักงาน (ครบ)

---

## 12. UI/UX

ภาษา: ไทยเป็นหลัก (ตามระบบเดิม) · ชื่อเมนู "Marketing Materials" · ใช้ MUI และ layout ของ Agency Care เดิมให้เหมือนกัน ไม่ทำธีมใหม่ · ใช้ได้บนมือถือ (เอเจนซี่ส่วนใหญ่ใช้โทรศัพท์) · อ้างอิงรูปแบบตามภาพตัวอย่างที่คุณแนบ: catalog การ์ด + สรุปรายการด้านขวา + ตะกร้า/สรุปคำขอแบบหน้าเดียว

### 12.1 ฝั่งเอเจนซี่ (External) — เมนูมีแค่ 3 รายการ

`Catalog` · `My Requisitions` · `ออกจากระบบ` (ไม่มีเมนูอื่นของ Agency Care)

**หน้า Catalog**
```
┌───────────────────────────────────────────────────────────────┐
│ Marketing Materials         โครงการ: [ LOVEIT ▾ ]   [ตะกร้า 3]│
├────────────┬──────────────────────────────────────────────────┤
│ หมวด       │  [ค้นหา…                          ]               │
│ ○ ทั้งหมด  │ ┌──────────┐ ┌──────────┐ ┌──────────┐           │
│ ○ Display  │ │  รูป     │ │  รูป     │ │  รูป     │           │
│ ○ Printed  │ │ โบรชัวร์ │ │ ของพรีเมียม│ │ ป้ายตั้งโต๊ะ│          │
│ ○ Gift     │ │ ● มีของ  │ │ ◐ เหลือน้อย│ │ ○ หมด    │           │
│ ○ General  │ │ ฟรี      │ │ ฿120/ชิ้น │ │ ฟรี      │           │
│ ประเภท     │ │[−] 50 [+]│ │[−] 10 [+]│ │  (เบิกไม่ได้)│         │
│ ☑ ฟรี ☑ มีค่าใช้จ่าย│ │[เพิ่มลงตะกร้า]│ │[เพิ่ม]  │ │          │           │
└────────────┴──────────────────────────────────────────────────┘
```
- สถานะสต็อกเป็นป้าย 3 แบบ (สี + ข้อความ + ไอคอน ไม่พึ่งสีอย่างเดียว) · ไม่แสดงตัวเลขคงเหลือ
- รายการ "หมด" กดเพิ่มไม่ได้ · เกินเพดาน `max_per_request` แสดงข้อความตรงช่อง
- ตะกร้าแยกตามประเภท Free/Paid (*สมมติฐาน 13.1*) — ถ้าเพิ่มรายการต่างประเภท ให้ถามสร้างคำขอแยก

**หน้าสรุปคำขอ (Checkout)**
```
1 รายการ ─ 2 วิธีรับ/ที่อยู่ ─ 3 ตรวจสอบและส่ง
ตารางรายการ: รูป | ชื่อ | จำนวน | ราคา/หน่วย | รวม
วิธีรับ ( ) รับเองที่สำนักงาน  ( ) จัดส่ง → ที่อยู่ [__________]
วัตถุประสงค์ [__________]   ต้องการภายใน [วันที่]   หมายเหตุ [__]
                                   ยอดก่อน VAT        1,200.00
                                   VAT 7%               84.00
                                   ยอดสุทธิ          1,284.00   (เฉพาะ Paid)
[บันทึกฉบับร่าง]                                  [ส่งคำขอ]
```
ยอดเงินที่แสดงมาจากเซิร์ฟเวอร์ (ปุ่มส่งเรียก API ที่คำนวณซ้ำ) · ปุ่มส่งปิดทันทีหลังกดและส่ง Idempotency-Key เดิมถ้าลองใหม่ · หลังส่งขึ้นเลขคำขอ

**My Requisitions** — ตารางพร้อมตัวกรองสถานะ · ป้ายสถานะภาษาคนอ่านรู้เรื่อง: "รออนุมัติ (ผู้ดูแลเอเจนซี่)", "รออนุมัติ (การตลาด)", "ถูกส่งกลับ — กรุณาแก้ไข", "อนุมัติแล้ว", "กำลังเตรียมของ", "พร้อมรับ", "ส่งมอบบางส่วน", "ส่งมอบแล้ว — รอยืนยันรับ", "เสร็จสิ้น", "ไม่อนุมัติ", "ยกเลิก"

**รายละเอียดคำขอ** — ด้านบน: ตัวติดตามสถานะ (stepper) · ด้านขวา: Timeline (ใครทำอะไรเมื่อไร พร้อมเหตุผลที่ส่งกลับ/ปฏิเสธเป็นกล่องเด่น) · ปุ่มตามสถานะ: แก้ไขและส่งใหม่ (เมื่อถูกส่งกลับ) · ยกเลิก · ยืนยันรับของ · สร้างใหม่จากคำขอนี้ (เมื่อถูกปฏิเสธ) · Paid: แสดงยอดที่ต้องชำระ/ชำระแล้ว/คงค้าง (ดูอย่างเดียว เอเจนซี่ไม่บันทึกชำระ)

### 12.2 ฝั่งพนักงาน (Internal) — ใต้เมนู Marketing Materials เดิม

| หน้า | ผู้ใช้ | เนื้อหา |
|---|---|---|
| **Approvals** (Inbox) | L1, L2 | รายการรอฉัน · กรองเอเจนซี่/โครงการ · เปิดแล้วเห็นรายการ จำนวน ราคา ยอดเงิน (Paid) ประวัติรอบก่อน · ปุ่ม **อนุมัติ / ส่งกลับแก้ไข / ปฏิเสธ** (สองอย่างหลังบังคับกรอกเหตุผล) · L2 ปรับจำนวนได้ในหน้าเดียวกัน |
| **Fulfilment** | Warehouse | คิว: อนุมัติแล้ว → เตรียม → พร้อมรับ → จ่าย · ฟอร์มจ่ายกรอกจำนวนจริงรายบรรทัด (ใส่ค่าเริ่มต้นเป็นยอดที่ค้าง) · แนบหลักฐานตามกติกาเดิม · แสดงเตือนถ้ายอดคงเหลือของคลังไม่พอก่อนกดยืนยัน |
| **Payments** | Finance | คำขอ Paid · ปุ่มบันทึกชำระ/คืนเงิน · วันที่ วิธี อ้างอิง แนบสลิป · แสดงยอดคงค้าง |
| **Dashboard** | L2, Admin | จำนวนตามสถานะ · ค้างอนุมัติเกิน N วัน · ยอดเบิกตามเอเจนซี่/โครงการ/สินค้า · สินค้าใกล้หมดตามคลัง · มูลค่า Paid (ก่อน VAT/VAT/สุทธิ) · รับชำระ/ค้างชำระ |
| **Reports** | ตามสิทธิ์ | ส่งออก Excel: รายการคำขอ, การเบิกตามเอเจนซี่, การเคลื่อนไหวสต็อก, ค่าใช้จ่ายและการชำระ — ป้องกัน formula injection (S10) |
| **Admin** | Admin | ผู้อนุมัติ L1/L2/Finance (เพิ่ม/ปิด/กำหนดเอเจนซี่-โครงการ) · ค่า VAT และ "ต้องชำระก่อนจ่าย" · เปิดสินค้าให้เอเจนซี่ + ราคา + รูป + เพดาน · ผูกคลังกับโครงการ · ผลซิงก์ Booking และรายการ unmatched |

หลักปฏิบัติ UI ที่ใช้ทุกหน้า: ปุ่มอันตราย/ที่ตัดสต็อกมีหน้ายืนยันที่สรุปสิ่งที่จะเกิด · ข้อความผิดพลาดบอกสาเหตุและวิธีแก้ (เช่น "ของไม่พอ: ป้ายตั้งโต๊ะ ว่าง 20 ต้องการ 30") · สถานะโหลด/ว่าง/ผิดพลาดครบทุกหน้า · ใช้งานด้วยคีย์บอร์ดได้ · เมนูที่ไม่มีสิทธิ์ไม่แสดง **และ** เรียกตรงแล้วโดนปฏิเสธที่เซิร์ฟเวอร์

### 12.3 การแจ้งเตือน

เหตุการณ์ → ผู้รับ: ส่งคำขอ → L1 · L1 อนุมัติ → L2 · L2 อนุมัติ/ปฏิเสธ/ส่งกลับ → เอเจนซี่ · พร้อมรับ/จ่ายแล้ว → เอเจนซี่ · อนุมัติ Paid → Finance · ไม่มีผู้อนุมัติที่ตรงเงื่อนไข → Admin · ช่องทาง: ในแอป (เดิม) + LINE ที่ระบบเดิมรองรับ · อีเมลยังไม่ได้ตั้งค่าในระบบเดิม จึงยังไม่นับ (17)

---

## 13. สมมติฐานและเรื่องที่ขอยืนยัน

ผมตั้งค่าเหล่านี้ไว้เพื่อให้ออกแบบต่อได้ — **ไม่ได้อยู่ในข้อตัดสินที่คุณอนุมัติ** กรุณายืนยันหรือแก้ไขก่อนเริ่มพัฒนา

| # | สมมติฐาน | ถ้าไม่ใช่ |
|---|---|---|
| 13.1 | หนึ่งคำขอมีรายการชนิดเดียว (Free หรือ Paid) ตะกร้าแยกกัน | ถ้าต้องผสมในใบเดียว ต้องปรับตรรกะยอดเงินและสถานะชำระระดับบรรทัด |
| 13.2 | คำขอ Paid ต้อง**ชำระครบก่อนจ่ายของ** (ตั้งปิดได้ในหน้า Admin) | ถ้าให้จ่ายของก่อนแล้วค่อยเก็บเงิน ปิดค่านี้ |
| 13.3 | หลังถูกส่งกลับและแก้แล้ว เริ่มอนุมัติที่ L1 ใหม่ทุกครั้ง | ทางเลือก: ย้อนกลับไปที่ระดับที่ส่งกลับ |
| 13.4 | L1 = แถวที่ Admin ระบุสำหรับเอเจนซี่นั้น → ถ้าไม่มี ใช้ `AgencyAssignment` ที่เป็น `agency_support_manager` → ถ้าไม่มี ใช้ `agency_support_manager` ทั้งหมดเป็นสำรอง | ปรับลำดับ/ตัดตัวสำรองได้ |
| 13.5 | ผู้อนุมัติ "คนใดคนหนึ่ง" ในชุดอนุมัติได้ | ถ้าต้องครบทุกคน เพิ่มตรรกะนับโควตา |
| 13.6 | คำขอถูกปฏิเสธแล้วสิ้นสุด ต้องสร้างใหม่ด้วย `copy` | ถ้าต้องการให้แก้ส่งซ้ำได้ ใช้ "ส่งกลับ" แทน |
| 13.7 | แยกหน้าที่: ผู้จ่ายของและผู้บันทึกชำระต้องไม่ใช่ผู้อนุมัติ L2 ของคำขอเดียวกัน | ทีมเล็กอาจเป็นคนเดียวกัน — ถ้าใช่ ตั้งเป็นค่าปิดได้ |
| 13.8 | การปัดเศษ VAT: ปัดต่อบรรทัด half-up 2 ตำแหน่ง แล้วรวม | ถ้าบัญชีใช้วิธีปัดที่ยอดรวม ปรับสูตร |
| 13.9 | รูปแบบเลขคำขอคงเดิม `MR-YYYYMMDD-NN` (ตัวอย่างข้อกำหนดเป็น `MR-2026-00001`) | ถ้าต้องการรูปแบบใหม่ ใช้เฉพาะ `flow_version = 2` |
| 13.10 | เอเจนซี่คนเดียวหลายบัญชีได้ และเห็นคำขอของ Agency เดียวกันทั้งหมด | ถ้าให้เห็นเฉพาะที่ตัวเองยื่น แก้ scope ใน DTO |

---

## 14. Migration, Rollback และ Feature flag

### 14.1 Feature flag (ตัวแปรสภาพแวดล้อม ปิดเป็นค่าเริ่มต้น)

| Flag | เปิดแล้วเกิดอะไร |
|---|---|
| `EXTERNAL_GUARD_ENFORCE` | Default Deny ทำงานจริง (ก่อนหน้านั้นโหมดบันทึกอย่างเดียว บอกว่า route ไหนจะถูกปฏิเสธ) |
| `BOOKING_SYNC_ENABLED` | งานซิงก์รันได้ |
| `AGENCY_PORTAL_ENABLED` | endpoint portal และ SSO exchange ตอบรับ |
| `MR_V2_ENABLED` | สร้างคำขอแบบ `flow_version = 2` ได้ · เมนูใหม่ปรากฏให้พนักงาน |

ปิด flag = พฤติกรรมกลับเป็นเดิมทันที ไม่ต้อง deploy · ข้อมูลที่สร้างไว้ยังอยู่ แต่ไม่มีใครเข้าถึง

### 14.2 ขั้นตอน (แต่ละขั้นต้องได้รับอนุญาตแยก ตามกฎ "ไม่ deploy Production ก่อนได้รับอนุญาต")

1. **Dev/Staging** — สร้างสภาพแวดล้อมแยก (Cloud SQL สำเนา + service แยก) ปิดบังข้อมูลส่วนบุคคล · ทุกอย่างพัฒนาและทดสอบที่นี่ก่อน
2. **ตรวจข้อมูล Production แบบอ่านอย่างเดียว** (คุณหรือผมรันผ่านคำสั่งที่คุณอนุมัติ): ไม่มีแถว `stock_balances.qty < 0` · จำนวน `agency_user` ที่มีอยู่ · ไม่มีโค้ด/ข้อมูลที่ลบแถวสมุดสต็อก · ชื่อคลังที่ผูกโครงการ
3. **สำรองฐานข้อมูล** Agency Care ก่อน migration ทุกครั้ง (backup แบบสั่งเอง + บันทึก ID)
4. **Migration แบบ additive** (`CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` ตามแบบ `applyPendingMigrations()`) — เปลี่ยนให้ขั้นใหม่ **ไม่กลืน error** และรันเป็นงานก่อน deploy
5. Deploy แบบ canary ไม่รับ traffic (`deploy.ps1` เดิม) → ตรวจ → ย้าย traffic · Booking deploy ผ่าน Cloud Build ตามเดิม
6. เปิด flag ทีละตัวตามลำดับ: `EXTERNAL_GUARD_ENFORCE` → `BOOKING_SYNC_ENABLED` → `MR_V2_ENABLED` (เฉพาะพนักงาน/ทดสอบ) → `AGENCY_PORTAL_ENABLED` (เริ่มกับเอเจนซี่นำร่อง 1–2 ราย)

### 14.3 Rollback

| ระดับ | วิธี | ผลต่อข้อมูล |
|---|---|---|
| ฟีเจอร์ | ปิด flag | ไม่แตะข้อมูล |
| โค้ด | `rollback.ps1` ย้อน revision (schema additive → โค้ดเก่าทำงานต่อได้) | ไม่แตะข้อมูล · คำขอ v2 ที่สร้างแล้วไม่แสดงในโค้ดเก่า |
| Booking | ปิด/เพิกถอน API key scope `read:agency-users` · ปิด endpoint SSO ด้วย flag · `agencyCode` เป็น nullable ไม่กระทบ | ไม่แตะข้อมูล |
| ฐานข้อมูล | ไฟล์ down (ด้านล่าง) — **ใช้เมื่อจำเป็นและได้รับอนุมัติเท่านั้น** หลังสำรองข้อมูลก่อนรัน | ลบตารางใหม่ 8 ตารางและคอลัมน์ใหม่ — เสียข้อมูลคำขอ v2 ทั้งหมด |

```sql
-- down (ย้อนลำดับ ตารางใหม่ก่อน แล้วคอลัมน์) — ร่างเพื่อตรวจ ยังไม่รันที่ใด
DROP TABLE IF EXISTS booking_sso_jti, booking_sync_runs, material_settings,
  material_request_issues, material_request_payments, material_role_assignments,
  material_request_approvals, material_request_items;
DROP INDEX IF EXISTS ux_stock_locations_project, ux_mr_idem, ix_mr_project, ix_users_agency;
ALTER TABLE stock_distributions DROP COLUMN IF EXISTS request_id, DROP COLUMN IF EXISTS issue_id;
ALTER TABLE material_requests DROP COLUMN IF EXISTS flow_version, … (ทุกคอลัมน์ใน 4.2);
ALTER TABLE stock_locations DROP COLUMN IF EXISTS project_id;
ALTER TABLE posm_items DROP COLUMN IF EXISTS image_path, … ;
ALTER TABLE projects DROP COLUMN IF EXISTS booking_code;
ALTER TABLE users DROP COLUMN IF EXISTS agency_id, DROP COLUMN IF EXISTS booking_user_id;
```

---

## 15. แผนทดสอบและเกณฑ์ผ่าน

### 15.1 ชั้นของการทดสอบ

| ชั้น | สิ่งที่ครอบคลุม |
|---|---|
| Unit | การคำนวณราคา/VAT (รวม VAT, ไม่รวม, ไม่มี VAT, ปัดเศษ, Free) · ตารางการเปลี่ยนสถานะ · การหาผู้อนุมัติ L1/L2 |
| **Integration บน PostgreSQL จริง** (ใหม่ — ระบบเดิมไม่มี) | จอง/จ่ายพร้อมกัน · idempotency · `CHECK` ทำงาน · trigger กันแก้ประวัติ · migration ขึ้น-ลง |
| API/Contract | schema ของ `agency-users` · ข้อผิดพลาดรูปแบบเดียวกัน · ไม่มีฟิลด์ต้องห้ามหลุดใน DTO ของ portal |
| Security | ทดสอบที่ไล่ route ทั้งหมดด้วย `agency_user` (5.3) · เจาะ IDOR (เปลี่ยนรหัสคำขอ/เอเจนซี่) · ticket หมดอายุ/ใช้ซ้ำ/ลายเซ็นผิด · บัญชีปิดแล้วเข้าไม่ได้ |
| E2E (Playwright) | เส้นทางเอเจนซี่: SSO → catalog → ส่ง → ถูกส่งกลับ → แก้ → อนุมัติ 2 ระดับ → จ่ายบางส่วน → ยืนยันรับ |
| Regression | ชุดทดสอบเดิมของ Booking (907) และ Agency Care (570) ต้องผ่านเท่าเดิม · หน้า `/inventory` เดิมทำงานเหมือนเดิม |
| Staging | ซ้อมเต็มเส้นทางกับข้อมูลสำเนา · ซ้อม rollback |

### 15.2 กรณีที่ต้องมีทดสอบโดยเฉพาะ (จากข้อกำหนดเพิ่มเติม)

- ยิง `issue` ซ้ำ 10 ครั้งพร้อมกันด้วยคีย์เดียว → ตัดสต็อกครั้งเดียว
- ยิง `issue` 2 คำขอพร้อมกันแย่งของชิ้นสุดท้าย → สำเร็จหนึ่ง ล้มหนึ่ง (409) ไม่ติดลบ
- อนุมัติ L2 สองคำขอพร้อมกันที่รวมกันเกินของ → อนุมัติได้ไม่เกินที่มี
- จ่ายเกิน `approved_qty` → ถูกปฏิเสธทั้งโดยโค้ดและ `CHECK`
- ผู้ยื่นอนุมัติเอง / คนเดียวอนุมัติสองระดับ → 403
- ส่งกลับแล้วแก้ส่งใหม่ → ประวัติรอบเก่ายังครบ ผู้อนุมัติรอบใหม่เริ่มที่ L1
- เอเจนซี่ A เปิดคำขอของ B → 404 · เรียก `/inventory`, `/posm/items`, `/distributions` ด้วย token เอเจนซี่ → 403
- ลองแก้/ลบแถวอนุมัติ/ชำระ/จ่ายด้วย SQL → trigger ปฏิเสธ

### 15.3 เกณฑ์ก่อนขออนุญาต deploy Production

ผ่านครบ: ทุกชั้นข้างต้น · ซ้อม migration ขึ้น/ลงบน staging · ซ้อม rollback · ผลตรวจข้อมูลก่อน migration (14.2 ข้อ 2) · คุณอนุมัติผลทดสอบเป็นลายลักษณ์อักษร

---

## 16. ลำดับงานพัฒนา (เมื่ออนุมัติเอกสารนี้)

PR เล็กและแยกโมดูล เพราะ trunk ของ Agency Care เปลี่ยนเร็ว (ประมาณ 40 PR/สัปดาห์) ทุกขั้นอยู่ใน branch แยก ทดสอบที่ staging ก่อน

| ขั้น | งาน | กระทบ Production |
|---|---|---|
| P0 | `ExternalAccessGuard` (โหมดบันทึก) + ชุดทดสอบไล่ route + ปิดช่อง S4/S6/S7 ที่เกี่ยวกับงานนี้ | ไม่ (บันทึกอย่างเดียว) |
| P1 | Migration additive + model Prisma + ค่าตั้งเริ่มต้น + ชุดทดสอบ integration บน Postgres จริง | ไม่ (ตารางว่าง) |
| P2 | Booking: `agencyCode` + `agency-users` + scope + SSO ticket · Agency Care: ซิงก์ + หน้า unmatched | ไม่ (ปิดหลัง flag) |
| P3 | Portal API + SSO exchange + DTO + catalog | ไม่ (ปิดหลัง flag) |
| P4 | Workflow 2 ระดับ + role assignments + admin | ไม่ |
| P5 | Issue/จอง/idempotency + สมุดสต็อก | ไม่ |
| P6 | VAT/ชำระเงิน | ไม่ |
| P7 | UI เอเจนซี่ + UI พนักงาน | ไม่ |
| P8 | Dashboard + Excel | ไม่ |
| P9 | ซ้อม staging เต็มรูปแบบ → ขออนุญาตเปิด flag ทีละตัวใน Production | ต้องได้รับอนุญาต |

---

## 17. สิ่งที่ยังยืนยันไม่ได้

- จำนวนบัญชี `agency_user` ที่มีอยู่ใน Production ตอนนี้ และ route ที่พวกเขาเข้าถึงได้จริง
- มีหน้าจอให้แก้ `AgencyAssignment` ในระบบเดิมหรือไม่ (ข้อกำหนดข้อ 3 ต้องการเปลี่ยนผู้รับผิดชอบโดยไม่แก้โค้ด) — ถ้าไม่มี ใช้แถว `approver_l1` ของหน้า Admin ใหม่แทน
- กลไกออก/ต่ออายุ token ของ Agency Care (อายุ, refresh, การเก็บ) — การออกแบบ SSO exchange ใช้กลไกเดิม รายละเอียดต้องอ่านโค้ดส่วน auth ตอนเริ่มพัฒนา
- ข้อมูลสต็อกจริงว่ามีแถวผิดเงื่อนไขของ `CHECK` ที่เสนอหรือไม่
- ว่า Cloud SQL ของ Agency Care รองรับสำเนา staging ได้ในโควตา/งบที่มี
- อีเมลแจ้งเตือน: ระบบเดิมยังไม่ตั้งค่า — ไม่ได้รวมในขอบเขต
- ผลกระทบด้านประสิทธิภาพของ advisory lock ตัวเดียวที่ปริมาณจริง — วัดบน staging
