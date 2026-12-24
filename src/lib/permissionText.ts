import { stripThai, type Lang } from '../i18n';

/**
 * คำอธิบายสิทธิ์/template เป็นภาษาอังกฤษ — ข้อความต้นฉบับใน services/userPermission.ts เป็นภาษาไทย
 * จึงต้องมีคู่ภาษาอังกฤษไว้แสดงเมื่อผู้ใช้เลือก EN (ไม่งั้นหน้า Users & Permissions ยังเป็นไทยทั้งหน้า)
 * test ตรวจว่าทุก function id และ template ที่มีมาในระบบมีคำแปลครบ
 */
export const FUNCTION_DESC_EN: Record<string, string> = {
  'inventory.view': 'View floor plans, unit plans and room status for the projects the user is granted',
  'inventory.unit_detail': 'Open unit details (price, size, images)',
  'inventory.download': 'Download / print the matrix as a file',
  'inventory.print': 'Print floor plans and the matrix',
  'customer.view': 'See customer name, phone and the booking salesperson in unit details',
  'reservation.reserve': 'Hold a unit (Pending) and reserve it (Reserved)',
  'reservation.cancel': 'Cancel one’s own holds / reservations',
  'booking.create': 'Record customer details and make a booking (Waiting Payment)',
  'booking.confirm': 'Confirm a sale — change the unit status to Booked/Sold',
  'quotation.view': 'View quotations created before',
  'quotation.create': 'Create a quotation from the unit details page',
  'quotation.discount': 'Apply a Special Price (discount) in a quotation, within the set limit',
  'quotation.approve': 'Quotation Approvals menu: approve / reject quotation requests',
  'report.view': 'Manager Dashboard menu: sales, status summary and reports',
  'report.export': 'Export reports to Excel/PDF',
  'room.view': 'Room Management menu: view all rooms as a table',
  'room.edit': 'Edit room info (type, size, view, direction, notes)',
  'room.price_edit': 'Edit TC / FQ / TQ prices',
  'room.status_edit': 'Change room status and customer info from Room Management',
  'room.delete': 'Delete rooms, or a whole project',
  'room.import_export': 'Import Excel/CSV files and export the room list',
  'room.images': 'Upload / edit images and descriptions on the unit details page',
  'project.view': 'Project Management menu: view projects, buildings, floors, plans',
  'project.manage': 'Create / edit / delete projects, buildings, floors; upload plans; import units',
  'admin.users': 'User Management menu: add / edit / delete users and passwords',
  'admin.permissions': 'Manage user permissions and templates',
  'admin.agency_permissions': 'Agency Permission Settings menu (the projects an agency can see)',
  'admin.integrations': 'Integrations menu: create and revoke API keys for external systems',
  'admin.audit': 'Audit Log menu: view and download the history of logins, quotations, downloads and admin actions',
};

export const TEMPLATE_DESC_EN: Record<string, string> = {
  'Sales': 'General sales: view rooms, hold/reserve, create quotations (no discount, cannot confirm a sale)',
  'Senior Sales': 'Senior sales: same as Sales + confirm sales, apply discounts and view the Dashboard',
  'Closer': 'Closer: confirm sales, discounts, approve quotations and edit room status in Room Management',
  'Sales Admin': 'Sales admin: full Room Management (except delete), import/export, edit room images and view the Dashboard',
  'Manager': 'Manager: everything except the Administration group',
  'Project Manager': 'Project manager: Project Management + full Room Management, no sales transactions',
  'Finance': 'Accounting / finance: view rooms, customers, Dashboard and export reports, no sales transactions',
  'Marketing': 'Marketing: view rooms, download/print the matrix, edit room images and descriptions',
  'Agency': 'Agency: view rooms and create quotations (no customer info, cannot hold rooms)',
  'Quotation Only': 'Quotations only',
  'Read Only': 'Read only: floor plans and details, no downloads, no transactions',
  'Admin': 'All functions, including Administration',
  'Audit': 'Auditor: sees every function and all data but cannot edit/add/delete anything (the server rejects every write request)',
};

/** คำอธิบายฟังก์ชันตามภาษาที่เลือก (ไม่มีคำแปล → ตัดไทยออกเท่าที่ทำได้) */
export const functionDesc = (fn: { id: string; desc: string }, lang: Lang): string =>
  lang === 'th' ? fn.desc : FUNCTION_DESC_EN[fn.id] ?? stripThai(fn.desc);

/** คำอธิบาย template: template ที่ผู้ดูแลสร้างเอง (ไม่มีคำแปล) แสดงตามที่เขียนไว้ */
export const templateDesc = (tpl: { name: string; description: string }, lang: Lang): string =>
  lang === 'th' ? tpl.description : TEMPLATE_DESC_EN[tpl.name] ?? tpl.description;
