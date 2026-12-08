export const demoEmployeeRole = "Employee";

export function canAddDemoEmployee(role?: string, previewRole?: string | null) {
  const allowed = (value?: string) => value === "Owner" || value === "Admin" || value === "Super Admin";
  return allowed(role) && (previewRole == null || allowed(previewRole));
}

export function normalizeDemoEmployeeName(value: string) {
  const name = value.trim().replace(/\s+/g, " ").normalize("NFKC");
  if (name.length < 2 || name.length > 80 || !/^[\p{L}][\p{L}\p{M}\p{N} .'’\-]*$/u.test(name)) {
    throw new Error("Enter a fictional employee name of 2–80 characters.");
  }
  return name;
}
