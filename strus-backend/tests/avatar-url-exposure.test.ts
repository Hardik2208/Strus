import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { MyProfileMapper } from "../src/modules/users/mappers/my-profile.mapper.js";
import { EventMapper } from "../src/modules/event/mapper/event.mapper.js";

const source = (relativePath: string) =>
  readFileSync(new URL(`../src/${relativePath}`, import.meta.url), "utf8");

test("my-profile mapper never returns the permanent avatar URL", () => {
  const response = MyProfileMapper.toResponse({
    id: "11111111-1111-4111-8111-111111111111",
    email: "user@example.com",
    profileCompleted: true,
    verificationLevel: "EMAIL_VERIFIED",
    lastLoginAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    profile: {
      username: "alice",
      firstName: "Alice",
      lastName: "Anderson",
      bio: null,
      avatarUrl: "https://res.cloudinary.com/demo/image/upload/v1/legacy.png",
      countryCode: "IN",
      timezone: "Asia/Kolkata",
    },
  } as never);

  assert.equal(response.avatarUrl, null);
});

test("event createdBy mapper never returns the permanent avatar URL", () => {
  const response = EventMapper.toCreatedByResponse({
    id: "11111111-1111-4111-8111-111111111111",
    profile: {
      username: "alice",
      firstName: "Alice",
      lastName: "Anderson",
      avatarUrl: "https://res.cloudinary.com/demo/image/upload/v1/legacy.png",
    },
  } as never);

  assert.equal(response.avatarUrl, null);
});

test("response mappers do not return a raw profile avatarUrl", () => {
  const mapperFiles = [
    "modules/users/mappers/my-profile.mapper.ts",
    "modules/communication/mappers/message.mapper.ts",
    "modules/communication/mappers/conversation.mapper.ts",
    "modules/communication/mappers/read-receipt.mapper.ts",
    "modules/workspace/mappers/workspace.mapper.ts",
    "modules/workspace/mappers/workspace-member.mapper.ts",
    "modules/workspace/mappers/workspace-invitation.mapper.ts",
    "modules/workspace/mappers/workspace-audit.mapper.ts",
    "modules/agreement/mappers/agreement-participant.mapper.ts",
    "modules/project/mappers/project-audit.mapper.ts",
    "modules/admin/mappers/admin-user.mapper.ts",
    "modules/admin/mappers/platform-admin-management.mapper.ts",
    "modules/event/mapper/event.mapper.ts",
  ];

  for (const file of mapperFiles) {
    const content = source(file);

    // A raw `avatarUrl: <expression>` assignment would expose the permanent
    // Cloudinary URL. Only `avatarUrl: null` is allowed in response mappers.
    // `avatarUrl: true` is a Prisma select projection and `avatarUrl: string`
    // is a type annotation; neither is a response value.
    const rawAssignments = content.match(
      /avatarUrl:\s*(?!null\b|true\b|false\b|string\b|number\b|boolean\b|Date\b|unknown\b|any\b)[A-Za-z_$][\w$.?!]*/g
    );

    assert.equal(
      rawAssignments,
      null,
      `${file} must not return a raw avatarUrl: ${rawAssignments?.join(", ")}`
    );
  }
});

test("workspace service does not return a raw profile avatarUrl", () => {
  const content = source("modules/workspace/services/workspace.service.ts");

  const rawAssignments = content.match(
    /avatarUrl:\s*(?!null\b)[A-Za-z_$][\w$.?!]*/g
  );

  assert.equal(
    rawAssignments,
    null,
    `workspace.service must not return a raw avatarUrl: ${rawAssignments?.join(", ")}`
  );
});
