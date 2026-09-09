"use client";

import { useState } from "react";
import { Field, inputClass } from "@/components/ui";

type UnitOption = { id: string; label: string; price: number };

/** เลือกยูนิต แล้วเติมราคาตั้งต้นให้อัตโนมัติ (แก้ไขได้) */
export function UnitPicker({ units, defaultUnitId }: { units: UnitOption[]; defaultUnitId?: string }) {
  const initial = units.find((u) => u.id === defaultUnitId) ?? null;
  const [unitId, setUnitId] = useState(initial?.id ?? "");
  const [price, setPrice] = useState(initial ? String(initial.price) : "");

  return (
    <>
      <Field label="ยูนิต (เฉพาะที่ว่าง)">
        <select
          name="unitId"
          required
          value={unitId}
          onChange={(e) => {
            const next = units.find((u) => u.id === e.target.value);
            setUnitId(e.target.value);
            if (next) setPrice(String(next.price));
          }}
          className={inputClass}
        >
          <option value="">— เลือกยูนิต —</option>
          {units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
        </select>
      </Field>
      <Field label="ราคาที่ตกลง (บาท)">
        <input
          name="agreedPrice"
          type="number"
          min={1}
          required
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          className={inputClass}
        />
      </Field>
    </>
  );
}
