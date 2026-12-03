/**
 * A fixed bcrypt hash (cost 12) used only to keep password verification time
 * comparable when an account does not exist or has no password. It does not
 * correspond to any usable account password.
 */
export const DUMMY_PASSWORD_HASH =
  "$2b$12$158m0nGSJewOtBw5Iim3leuMhsiZFJ47zS5CuCHkfii/fn0Hi1Q9a";

export function passwordHashForTimingVerification(
  user: { passwordHash?: string | null } | null
): string {
  return user?.passwordHash ?? DUMMY_PASSWORD_HASH;
}
