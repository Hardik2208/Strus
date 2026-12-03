import type jwt from "jsonwebtoken";

/**
 * All tokens issued by Strus are HS256. Pinning the accepted algorithm prevents
 * a same-secret HS384/HS512 token from being treated as a valid Strus token.
 * Issuer and audience binding are intentionally not added here: that would
 * invalidate existing 30-day refresh sessions and is a separate decision.
 */
export const JWT_VERIFY_OPTIONS: jwt.VerifyOptions = {
  algorithms: ["HS256"],
};
