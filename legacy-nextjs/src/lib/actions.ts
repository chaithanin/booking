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
import {
  can,
  clearSessionCookie,
  getCurrentUser,
  hashPassword,
  setSessionCookie,
  verifyPassword,
  type SessionUser,
} from "@/lib/auth";

export type ActionState = { error?: string; success?: string } | undefined;

// ---------- helpers ----------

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

const optionalEmail = z
  .union([z.literal(""), z.string().trim().email("อีเมลไม่ถูกต้อง")])
  .transform((v) => v || null)
  .optional();

const optionalDateTime = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : new Date(v)))
  .pipe(z.date().nullable())
  .optional();

const checkbox = z.preprocess((v) => v === "on" || v === "true", z.boolean());
const money = z.coerce.number().int().nonnegative();
const percent = z.coerce.number().min(0).max(100);

function firstError(err: z.ZodError): string {
  return err.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
}

const NO_PERMISSION = "คุณไม่มีสิทธิ์ทำรายการนี้";

async function requireLogin(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

function revalidateAll() {
  for (const p of ["/", "/projects", "/units", "/customers", "/agencies", "/bookings", "/followups", "/reports/commissions"]) {
    revalidatePath(p);
  }
}

// ---------- เข้าสู่ระบบ ----------

const loginSchema = z.object({
  username: z.string().trim().min(1, "กรุณากรอกชื่อผู้ใช้"),
  password: z.string().min(1, "กรุณากรอกรหัสผ่าน"),
  next: z.string().optional(),
});

export async function login(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { username, password, next } = parsed.data;

  const user = await prisma.user.findUnique({ where: { username: username.toLowerCase() } });
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return { error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" };
  }
  try {
    await setSessionCookie(user.id);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "ตั้งค่า session ไม่สำเร็จ" };
  }
  redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout(): Promise<void> {
  await clearSessionCookie();
  redirect("/login");
}

// ---------- ผู้ใช้ (ADMIN) ----------

const userSchema = z.object({
  username: z.string().trim().toLowerCase().min(3, "ชื่อผู้ใช้อย่างน้อย 3 ตัวอักษร").regex(/^[a-z0-9_.-]+$/, "ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 _ . -"),
  name: z.string().trim().min(1, "กรุณากรอกชื่อ"),
  password: z.string().min(8, "รหัสผ่านอย่างน้อย 8 ตัวอักษร"),
  role: z.enum(["ADMIN", "CLOSER", "SALES"]),
});

export async function createUser(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireLogin();
  if (!can.manageUsers(me)) return { error: NO_PERMISSION };
  const parsed = userSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { password, ...rest } = parsed.data;
  if (await prisma.user.findUnique({ where: { username: rest.username } })) {
    return { error: "ชื่อผู้ใช้นี้มีอยู่แล้ว" };
  }
  await prisma.user.create({ data: { ...rest, passwordHash: hashPassword(password) } });
  revalidatePath("/users");
  return { success: `เพิ่มผู้ใช้ ${rest.username} เรียบร้อย` };
}

export async function deleteUser(formData: FormData): Promise<void> {
  const me = await requireLogin();
  if (!can.manageUsers(me)) return;
  const id = String(formData.get("id") ?? "");
  if (!id || id === me.id) return; // ห้ามลบตัวเอง
  await prisma.user.delete({ where: { id } });
  revalidatePath("/users");
}

const passwordSchema = z
  .object({
    current: z.string().min(1, "กรุณากรอกรหัสผ่านปัจจุบัน"),
    password: z.string().min(8, "รหัสผ่านใหม่อย่างน้อย 8 ตัวอักษร"),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { message: "รหัสผ่านใหม่ไม่ตรงกัน", path: ["confirm"] });

export async function changePassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireLogin();
  const parsed = passwordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const user = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });
  if (!verifyPassword(parsed.data.current, user.passwordHash)) return { error: "รหัสผ่านปัจจุบันไม่ถูกต้อง" };
  await prisma.user.update({ where: { id: me.id }, data: { passwordHash: hashPassword(parsed.data.password) } });
  return { success: "เปลี่ยนรหัสผ่านเรียบร้อย" };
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
  await requireLogin();
  const parsed = projectSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  await prisma.project.create({ data: parsed.data });
  revalidateAll();
  return { success: "เพิ่มโครงการเรียบร้อย" };
}

export async function updateProject(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireLogin();
  if (!can.manageMaster(me)) return { error: NO_PERMISSION };
  const id = String(formData.get("id") ?? "");
  const parsed = projectSchema.safeParse(Object.fromEntries(formData));
  if (!id || !parsed.success) return { error: parsed.success ? "ไม่พบโครงการ" : firstError(parsed.error) };
  await prisma.project.update({ where: { id }, data: parsed.data });
  revalidateAll();
  revalidatePath(`/projects/${id}`);
  return { success: "บันทึกการแก้ไขเรียบร้อย" };
}

export async function deleteProject(formData: FormData): Promise<void> {
  const me = await requireLogin();
  if (!can.manageMaster(me)) return;
  const id = String(formData.get("id") ?? "");
  const bookings = await prisma.booking.count({ where: { unit: { projectId: id } } });
  if (bookings > 0) redirect(`/projects/${id}?error=has-bookings`);
  await prisma.project.delete({ where: { id } });
  revalidateAll();
  redirect("/projects");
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
  await requireLogin();
  const parsed = unitSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { projectId, unitNo } = parsed.data;
  const dup = await prisma.unit.findUnique({ where: { projectId_unitNo: { projectId, unitNo } } });
  if (dup) return { error: `เลขห้อง ${unitNo} มีอยู่แล้วในโครงการนี้` };
  await prisma.unit.create({ data: parsed.data });
  revalidateAll();
  revalidatePath(`/projects/${projectId}`);
  return { success: `เพิ่มยูนิต ${unitNo} เรียบร้อย` };
}

export async function updateUnit(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireLogin();
  if (!can.manageMaster(me)) return { error: NO_PERMISSION };
  const id = String(formData.get("id") ?? "");
  const parsed = unitSchema.safeParse(Object.fromEntries(formData));
  if (!id || !parsed.success) return { error: parsed.success ? "ไม่พบยูนิต" : firstError(parsed.error) };
  const { projectId, unitNo } = parsed.data;
  const dup = await prisma.unit.findUnique({ where: { projectId_unitNo: { projectId, unitNo } } });
  if (dup && dup.id !== id) return { error: `เลขห้อง ${unitNo} มีอยู่แล้วในโครงการนี้` };
  await prisma.unit.update({ where: { id }, data: parsed.data });
  revalidateAll();
  revalidatePath(`/projects/${projectId}`);
  return { success: "บันทึกการแก้ไขเรียบร้อย" };
}

export async function deleteUnit(formData: FormData): Promise<void> {
  const me = await requireLogin();
  if (!can.manageMaster(me)) return;
  const id = String(formData.get("id") ?? "");
  const unit = await prisma.unit.findUnique({ where: { id }, include: { _count: { select: { bookings: true } } } });
  if (!unit) return;
  if (unit._count.bookings > 0) redirect(`/projects/${unit.projectId}?error=unit-has-bookings`);
  await prisma.unit.delete({ where: { id } });
  revalidateAll();
  redirect(`/projects/${unit.projectId}`);
}

// ---------- เอเจนซี่ ----------

const agencySchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อเอเจนซี่"),
  contact: optionalText,
  phone: optionalText,
  email: optionalEmail,
  isVip: checkbox,
  commissionRate: percent,
  note: optionalText,
});

export async function createAgency(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const parsed = agencySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  await prisma.agency.create({ data: parsed.data });
  revalidateAll();
  return { success: "เพิ่มเอเจนซี่เรียบร้อย" };
}

export async function updateAgency(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireLogin();
  if (!can.manageMaster(me)) return { error: NO_PERMISSION };
  const id = String(formData.get("id") ?? "");
  const parsed = agencySchema.safeParse(Object.fromEntries(formData));
  if (!id || !parsed.success) return { error: parsed.success ? "ไม่พบเอเจนซี่" : firstError(parsed.error) };
  await prisma.agency.update({ where: { id }, data: parsed.data });
  revalidateAll();
  revalidatePath(`/agencies/${id}`);
  return { success: "บันทึกการแก้ไขเรียบร้อย" };
}

export async function deleteAgency(formData: FormData): Promise<void> {
  const me = await requireLogin();
  if (!can.manageMaster(me)) return;
  const id = String(formData.get("id") ?? "");
  const bookings = await prisma.booking.count({ where: { agencyId: id } });
  if (bookings > 0) redirect(`/agencies/${id}?error=has-bookings`);
  await prisma.agency.delete({ where: { id } });
  revalidateAll();
  redirect("/agencies");
}

// ---------- ลูกค้า ----------

const customerSchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อลูกค้า"),
  phone: optionalText,
  email: optionalEmail,
  nationality: optionalText,
  age: optionalInt,
  budget: optionalInt,
  inThailand: checkbox,
  firstTimeBuyer: checkbox,
  note: optionalText,
});

export async function createCustomer(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const parsed = customerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  await prisma.customer.create({ data: parsed.data });
  revalidateAll();
  return { success: "เพิ่มลูกค้าเรียบร้อย" };
}

export async function updateCustomer(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireLogin();
  if (!can.manageMaster(me) && me.role !== "SALES" && me.role !== "CLOSER") return { error: NO_PERMISSION };
  const id = String(formData.get("id") ?? "");
  const parsed = customerSchema.safeParse(Object.fromEntries(formData));
  if (!id || !parsed.success) return { error: parsed.success ? "ไม่พบลูกค้า" : firstError(parsed.error) };
  await prisma.customer.update({ where: { id }, data: parsed.data });
  revalidateAll();
  revalidatePath(`/customers/${id}`);
  return { success: "บันทึกการแก้ไขเรียบร้อย" };
}

export async function deleteCustomer(formData: FormData): Promise<void> {
  const me = await requireLogin();
  if (!can.manageMaster(me)) return;
  const id = String(formData.get("id") ?? "");
  const bookings = await prisma.booking.count({ where: { customerId: id } });
  if (bookings > 0) redirect(`/customers/${id}?error=has-bookings`);
  await prisma.customer.delete({ where: { id } });
  revalidateAll();
  redirect("/customers");
}

// ---------- การติดตาม / นัดหมาย ----------

const followUpSchema = z.object({
  customerId: z.string().min(1, "กรุณาเลือกลูกค้า"),
  agencyId: optionalText,
  type: z.enum(["CALL", "VIDEO_CALL", "APPOINTMENT", "VISIT", "NOTE"]),
  note: optionalText,
  dueAt: optionalDateTime,
  done: checkbox,
});

export async function createFollowUp(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireLogin();
  const parsed = followUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { done, ...data } = parsed.data;
  await prisma.followUp.create({
    data: { ...data, doneAt: done ? new Date() : null, createdBy: me.name },
  });
  revalidatePath("/followups");
  revalidatePath(`/customers/${data.customerId}`);
  revalidatePath("/");
  return { success: "บันทึกการติดตามเรียบร้อย" };
}

export async function toggleFollowUpDone(formData: FormData): Promise<void> {
  await requireLogin();
  const id = String(formData.get("id") ?? "");
  const fu = await prisma.followUp.findUnique({ where: { id } });
  if (!fu) return;
  await prisma.followUp.update({ where: { id }, data: { doneAt: fu.doneAt ? null : new Date() } });
  revalidatePath("/followups");
  revalidatePath(`/customers/${fu.customerId}`);
  revalidatePath("/");
}

export async function deleteFollowUp(formData: FormData): Promise<void> {
  const me = await requireLogin();
  const id = String(formData.get("id") ?? "");
  const fu = await prisma.followUp.findUnique({ where: { id } });
  if (!fu) return;
  if (!can.manageMaster(me) && fu.createdBy !== me.name) return;
  await prisma.followUp.delete({ where: { id } });
  revalidatePath("/followups");
  revalidatePath(`/customers/${fu.customerId}`);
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
  const me = await requireLogin();
  const parsed = bookingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const data = parsed.data;

  let bookingId: string;
  try {
    bookingId = await prisma.$transaction(async (tx) => {
      const unit = await tx.unit.findUnique({ where: { id: data.unitId } });
      if (!unit) throw new Error("ไม่พบยูนิตที่เลือก");
      if (unit.status !== "AVAILABLE") throw new Error("ยูนิตนี้ไม่ว่างแล้ว (ถูกจองหรือขายไปแล้ว)");
      const agency = data.agencyId ? await tx.agency.findUnique({ where: { id: data.agencyId } }) : null;
      const booking = await tx.booking.create({
        data: {
          ...data,
          salesRep: data.salesRep ?? me.name,
          commissionRate: agency ? agency.commissionRate : null,
          status: "PENDING",
        },
      });
      await tx.unit.update({ where: { id: unit.id }, data: { status: "RESERVED" } });
      return booking.id;
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "บันทึกการจองไม่สำเร็จ" };
  }

  revalidateAll();
  redirect(`/bookings?created=${bookingId}`);
}

export async function updateBookingStatus(formData: FormData): Promise<void> {
  const me = await requireLogin();
  if (!can.changeBookingStatus(me)) return;
  const id = String(formData.get("id") ?? "");
  const next = String(formData.get("status") ?? "") as BookingStatus;
  if (!id || !(next in BOOKING_TRANSITIONS)) return;

  await prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({ where: { id } });
    if (!booking) return;
    const allowed = BOOKING_TRANSITIONS[booking.status as BookingStatus] ?? [];
    if (!allowed.includes(next)) return;
    await tx.booking.update({
      where: { id },
      data: { status: next, closer: booking.closer ?? (next === "CONFIRMED" ? me.name : undefined) },
    });
    await tx.unit.update({
      where: { id: booking.unitId },
      data: { status: UNIT_STATUS_FOR_BOOKING[next] },
    });
  });

  revalidateAll();
}
