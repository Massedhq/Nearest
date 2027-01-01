/**
 * One login, two sides (2026-12-31, owner): a professional who is also a student adds a Student side to the same
 * login (users.also_student_at + a student_profiles row) and goes through the normal student verification.
 * Pure helper, safe anywhere.
 */
type U = { accountType: string; alsoStudentAt?: Date | null } | null | undefined;

/** Uses the student app: a student account, or a professional who added their Student side. */
export const actsAsStudent = (u: U) => Boolean(u && (u.accountType === "student" || (u.accountType === "professional" && u.alsoStudentAt)));

/** A professional with a Student side (shows the switch between My business and Book as a student). */
export const hasBothSides = (u: U) => Boolean(u && u.accountType === "professional" && u.alsoStudentAt);
