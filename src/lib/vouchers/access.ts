import type { SessionEmployee } from "@/lib/session";

// Vouchery: wyłącznie admin (konta pracowników). Stanowisko recepcji (wspólne,
// PIN kiosku) ma dostęp osobno, przez /recepcja/vouchery.
export function canUseVouchers(employee: SessionEmployee): boolean {
  return employee.roles.includes("admin");
}
