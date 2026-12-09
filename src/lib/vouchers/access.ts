import type { SessionEmployee } from "@/lib/session";

// Spec pkt 1: zakładka Vouchery dla recepcji i admina (nie w /marketing).
export function canUseVouchers(employee: SessionEmployee): boolean {
  return employee.roles.includes("recepcja") || employee.roles.includes("admin");
}
