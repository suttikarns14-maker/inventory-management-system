import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Same rules as `password` in backend/src/dtos/index.ts. Only new passwords must pass them. */
export const PASSWORD_RULES: { pattern: RegExp; label: string }[] = [
  { pattern: /.{8,}/, label: 'อย่างน้อย 8 ตัวอักษร' },
  { pattern: /[a-z]/, label: 'ตัวพิมพ์เล็ก (a-z)' },
  { pattern: /[A-Z]/, label: 'ตัวพิมพ์ใหญ่ (A-Z)' },
  { pattern: /[0-9]/, label: 'ตัวเลข (0-9)' },
  { pattern: /[!-\/:-@\[-`{-~]/, label: 'อักขระพิเศษ เช่น ! @ # $ %' },
];

export const PASSWORD_HINT = 'อย่างน้อย 8 ตัว มีตัวพิมพ์เล็ก ตัวพิมพ์ใหญ่ ตัวเลข และอักขระพิเศษ';

/** Error `{ password: "ยังขาด: ..." }` listing the rules the value does not meet yet. */
export const strongPassword: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = String(control.value ?? '');
  if (!value) return null; // leave empty values to Validators.required
  const missing = PASSWORD_RULES.filter((r) => !r.pattern.test(value)).map((r) => r.label);
  if (value.length > 100) missing.push('ไม่เกิน 100 ตัวอักษร');
  return missing.length ? { password: `ยังขาด: ${missing.join(', ')}` } : null;
};
