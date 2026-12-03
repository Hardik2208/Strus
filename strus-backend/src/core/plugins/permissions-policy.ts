import type {
  NextFunction,
  Request,
  Response,
} from "express";

const POLICY = [
  "accelerometer=()",
  "camera=()",
  "geolocation=()",
  "microphone=()",
  "payment=()",
  "usb=()",
].join(", ");

export function permissionsPolicyMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader("Permissions-Policy", POLICY);
  next();
}
