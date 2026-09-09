"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  BOOKING_TRANSITIONS,
  UNIT_STATUS_FOR_BOOKING,
  type BookingStatus,
} from "@/lib/constants";

export type ActionState = { error?: string; success?: string } | undefined;

const optionalText = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

const optionalInt = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : Number(v)))
  .pipe(z.number().int().nonnegative().nullable())
  .optional();

const optionalFloat = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : Number(v)))
  .pipe(z.number().nonnegative().nullable())
  .optional();

const money = z.coerce.number().int().nonnegative();

function firstError(err: z.ZodError): string {
  const issue = err.issues[0];
  return issue.message;
}

// ---------- โครงการ ----------

const projectSchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อโครงการ"),
  location: z.string().trim().min(1, "กรุณาเลือกทำเล"),
  type: z.enum(["HIGH_RISE", "LOW_RISE", "HOUSE"]),
  status: z.enum(["SELLING", "COMPLETED", "SOLD_OUT"]),
  note: optionalText,
});

export async function createProject(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = projectSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  await prisma.project.create({ data: parsed.data });
  revalidatePath("/projects");
  revalidatePath("/");
  return { success: "เพิ่มโครงการเรียบร้อย" };
}

// ---------- ยูนิต ----------

const unitSchema = z.object({
  projectId: z.string().min(1),
  unitNo: z.string().trim().min(1, "กรุณากรอกเลขห้อง"),
  floor: optionalInt,
  unitType: z.enum(["STUDIO", "ONE_BED", "TWO_BED", "THREE_BED", "PENTHOUSE", "HOUSE"]),
  sizeSqm: optionalFloat,
  price: money.min(1, "กรุณากรอกราคา"),
  view: optionalText,
});

export async function createUnit(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = unitSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { projectId, unitNo } = parsed.data;
  const dup = await prisma.unit.findUnique({ where: { projectId_unitNo: { projectId, unitNo } } });
  if (dup) return { error: `เลขห้อง ${unitNo} มีอยู่แล้วในโครงการนี้` };
  await prisma.unit.create({ data: parsed.data });
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/units");
  revalidatePath("/");
  return { success: `เพิ่มยูนิต ${unitNo} เรียบร้อย` };
}

// ---------- เอเจนซี่ ----------

const agencySchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อเอเจนซี่"),
  contact: optionalText,
  phone: optionalText,
  email: z.union([z.literal(""), z.string().trim().email("อีเมลไม่ถูกต้อง")]).transform((v) => v || null).optional(),
  isVip: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});

export async function createAgency(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = agencySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  await prisma.agency.create({ data: parsed.data });
  revalidatePath("/agencies");
  return { success: "เพิ่มเอเจนซี่เรียบร้อย" };
}

// ---------- ลูกค้า ----------

const customerSchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อลูกค้า"),
  phone: optionalText,
  email: z.union([z.literal(""), z.string().trim().email("อีเมลไม่ถูกต้อง")]).transform((v) => v || null).optional(),
  nationality: optionalText,
  age: optionalInt,
  budget: optionalInt,
  inThailand: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
  firstTimeBuyer: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
  note: optionalText,
});

export async function createCustomer(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = customerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  await prisma.customer.create({ data: parsed.data });
  revalidatePath("/customers");
  return { success: "เพิ่มลูกค้าเรียบร้อย" };
}

// ---------- การจอง ----------

const bookingSchema = z.object({
  unitId: z.string().min(1, "กรุณาเลือกยูนิต"),
  customerId: z.string().min(1, "กรุณาเลือกลูกค้า"),
  agencyId: optionalText,
  agreedPrice: money.min(1, "กรุณากรอกราคาที่ตกลง"),
  deposit: money,
  salesRep: optionalText,
  closer: optionalText,
  note: optionalText,
});

export async function createBooking(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = bookingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const data = parsed.data;

  let bookingId: string;
  try {
    bookingId = await prisma.$transaction(async (tx) => {
      const unit = await tx.unit.findUnique({ where: { id: data.unitId } });
      if (!unit) throw new Error("ไม่พบยูนิตที่เลือก");
      if (unit.status !== "AVAILABLE") throw new Error("ยูนิตนี้ไม่ว่างแล้ว (ถูกจองหรือขายไปแล้ว)");
      const booking = await tx.booking.create({ data: { ...data, status: "PENDING" } });
      await tx.unit.update({ where: { id: unit.id }, data: { status: "RESERVED" } });
      return booking.id;
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "บันทึกการจองไม่สำเร็จ" };
  }

  revalidatePath("/bookings");
  revalidatePath("/units");
  revalidatePath("/");
  redirect(`/bookings?created=${bookingId}`);
}

export async function updateBookingStatus(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const next = String(formData.get("status") ?? "") as BookingStatus;
  if (!id || !(next in BOOKING_TRANSITIONS)) return;

  await prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({ where: { id } });
    if (!booking) return;
    const allowed = BOOKING_TRANSITIONS[booking.status as BookingStatus] ?? [];
    if (!allowed.includes(next)) return;
    await tx.booking.update({ where: { id }, data: { status: next } });
    await tx.unit.update({
      where: { id: booking.unitId },
      data: { status: UNIT_STATUS_FOR_BOOKING[next] },
    });
  });

  revalidatePath("/bookings");
  revalidatePath("/units");
  revalidatePath("/");
}
