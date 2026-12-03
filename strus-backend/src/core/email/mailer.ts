import nodemailer from "nodemailer";

import { env } from "../config/env.js";

export const transporter =
  nodemailer.createTransport({
    host: env.SMTP_HOST,

    port: env.SMTP_PORT,

    secure: env.SMTP_PORT === 465,

    requireTLS: true,

    auth: {
      user: env.SMTP_USER,

      pass: env.SMTP_PASS,
    },
  });
