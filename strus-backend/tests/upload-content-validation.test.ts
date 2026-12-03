import assert from "node:assert/strict";
import test from "node:test";

import { ErrorCode } from "../src/core/errors/ErrorCodes.js";
import {
  validateUploadedFileContent,
} from "../src/core/upload/validate-upload-content.js";

const options = {
  errorCode: ErrorCode.INVALID_FILE_TYPE,
};

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64"
);
const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
  "utf8"
);

test("binary uploads must match their magic bytes", async () => {
  await validateUploadedFileContent(
    { buffer: PNG, mimetype: "image/png" },
    options
  );

  await assert.rejects(
    validateUploadedFileContent(
      { buffer: PNG, mimetype: "image/jpeg" },
      options
    ),
    (error: unknown) =>
      error instanceof Error &&
      "code" in error &&
      error.code === ErrorCode.INVALID_FILE_TYPE
  );

  await assert.rejects(
    validateUploadedFileContent(
      { buffer: Buffer.alloc(0), mimetype: "image/png" },
      options
    )
  );
});

test("declared text uploads cannot smuggle binary content", async () => {
  await validateUploadedFileContent(
    {
      buffer: Buffer.from("hello, world\n", "utf8"),
      mimetype: "text/plain",
    },
    options
  );

  await assert.rejects(
    validateUploadedFileContent(
      { buffer: PDF, mimetype: "text/plain" },
      options
    )
  );

  await assert.rejects(
    validateUploadedFileContent(
      {
        buffer: Buffer.from([0x68, 0x00, 0x69]),
        mimetype: "application/json",
      },
      options
    )
  );
});

test("undetectable binary formats require an explicit generic MIME", async () => {
  await assert.rejects(
    validateUploadedFileContent(
      {
        buffer: Buffer.from("custom-binary-format"),
        mimetype: "application/pdf",
      },
      options
    )
  );

  await validateUploadedFileContent(
    {
      buffer: Buffer.from("custom-binary-format"),
      mimetype: "application/octet-stream",
    },
    options
  );
});
