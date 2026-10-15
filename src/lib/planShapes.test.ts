import { describe, expect, it } from "vitest";
import { boundsOf, moveShape } from "./planShapes";
import type { PlanShape } from "../services/projects";

const rect = (x1: number, y1: number, x2: number, y2: number, over: Partial<PlanShape> = {}): PlanShape => ({
  id: "s1", room: "0101", type: "rect", points: [{ x: x1, y: y1 }, { x: x2, y: y2 }], ...over,
});

describe("boundsOf", () => {
  it("หากรอบนอกสุดของรูปหลายเหลี่ยม", () => {
    expect(boundsOf([{ x: 10, y: 50 }, { x: 30, y: 20 }, { x: 5, y: 40 }])).toEqual({ minX: 5, minY: 20, maxX: 30, maxY: 50 });
  });
});

describe("moveShape", () => {
  it("เลื่อนทุกจุดด้วยระยะเดียวกัน", () => {
    const s = moveShape(rect(10, 10, 20, 30), 5, -5);
    expect(s.points).toEqual([{ x: 15, y: 5 }, { x: 25, y: 25 }]);
  });

  it("ลากชนขอบแล้วหยุด — ขนาดรูปต้องไม่เปลี่ยน", () => {
    // บั๊กเดิม: ตัดค่าทีละจุด จุดที่ชนขอบหยุด จุดอื่นเลื่อนต่อ รูปเลยถูกบีบผิดรูปถาวร
    const before = rect(80, 10, 95, 30);
    const after = moveShape(before, 20, 0);
    expect(after.points).toEqual([{ x: 85, y: 10 }, { x: 100, y: 30 }]);
    const w = (s: PlanShape) => s.points[1].x - s.points[0].x;
    expect(w(after)).toBe(w(before)); // กว้างเท่าเดิม ไม่ถูกบีบ
  });

  it("ชนขอบซ้าย/บนก็ไม่บีบเหมือนกัน", () => {
    const after = moveShape(rect(5, 5, 25, 15), -20, -20);
    expect(after.points).toEqual([{ x: 0, y: 0 }, { x: 20, y: 10 }]);
  });

  it("รูปที่กว้างเต็มภาพอยู่แล้ว ลากไปไหนไม่ได้", () => {
    const before = rect(0, 0, 100, 100);
    expect(moveShape(before, 10, 10)).toBe(before);
  });

  it("ป้ายชื่อเลื่อนตามรูปด้วยระยะเดียวกัน และไม่หลุดออกนอกภาพ", () => {
    const s = moveShape(rect(10, 10, 30, 20, { label: { x: 20, y: 15 } }), 10, 5);
    expect(s.label).toEqual({ x: 30, y: 20 });
    const atEdge = moveShape(rect(80, 80, 100, 100, { label: { x: 95, y: 95 } }), 50, 50);
    expect(atEdge.label).toEqual({ x: 95, y: 95 }); // ขยับไม่ได้แล้ว ป้ายจึงอยู่ที่เดิม
  });

  it("รูปหลายเหลี่ยมก็เลื่อนทั้งรูป ไม่เสียรูปทรง", () => {
    const poly: PlanShape = { id: "p", room: "", type: "polygon", points: [{ x: 90, y: 10 }, { x: 95, y: 20 }, { x: 85, y: 20 }] };
    const after = moveShape(poly, 20, 0);
    expect(after.points).toEqual([{ x: 95, y: 10 }, { x: 100, y: 20 }, { x: 90, y: 20 }]);
  });

  it("รูปที่ไม่มีจุดเลยไม่ทำให้ล้ม", () => {
    const empty: PlanShape = { id: "e", room: "", type: "rect", points: [] };
    expect(moveShape(empty, 5, 5)).toBe(empty);
  });
});
