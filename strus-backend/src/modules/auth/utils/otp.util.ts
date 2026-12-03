import crypto from "node:crypto";

export class OtpUtil {
  static generate(): string {
    return crypto
      .randomInt(0, 1000000)
      .toString()
      .padStart(6, "0");
  }

  static hash(otp: string): string {
    return crypto
      .createHash("sha256")
      .update(otp)
      .digest("hex");
  }

  static verify(
    otp: string,
    hash: string
  ): boolean {
    return this.hash(otp) === hash;
  }
}