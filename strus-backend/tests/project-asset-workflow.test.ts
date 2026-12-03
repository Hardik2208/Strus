/**
 * PURE/STATIC CHECKS ONLY.
 *
 * This file tests pure helpers, DTO contract parsing, mapper output, and static
 * source wiring. It is NOT a DB, Redis, or Cloudinary integration test: no
 * migration, database write, cache connection, upload, or signed-delivery call
 * is performed.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { ErrorCode } from "../src/core/errors/ErrorCodes.js";
import { ExecutionAuditAction } from "../src/generated/prisma/enums.js";
import { createProjectAssetSchema } from "../src/modules/execution/dtos/create-project-asset.dto.js";
import { ProjectAssetMapper } from "../src/modules/execution/mappers/project-asset.mapper.js";
import { ProjectAssetValidator } from "../src/modules/execution/validators/project-asset.validator.js";
import {
  buildAssetFilePersistenceData,
  canViewAsset,
  getAssetDeliveryMode,
  isAllowedAssetMimeType,
  PROJECT_ASSET_ALLOWED_MIME_TYPES,
  PROJECT_ASSET_AUTHENTICATED_FOLDER,
  PROJECT_ASSET_MAX_FILES,
  PROJECT_ASSET_MAX_FILE_BYTES,
  PROJECT_ASSET_SIGNED_URL_TTL_SECONDS,
  sanitizeAssetFileName,
  validateAssetAppendFiles,
} from "../src/modules/execution/utils/asset-workflow.js";

const source = (path: string) =>
  readFileSync(path, "utf8").replace(/\s+/g, " ");

const projectId = "11111111-1111-4111-8111-111111111111";
const assetId = "22222222-2222-4222-8222-222222222222";
const participantA = "33333333-3333-4333-8333-333333333333";
const participantB = "44444444-4444-4444-8444-444444444444";

const file = (
  name: string,
  size: number,
  mimetype = "application/pdf"
) =>
  ({
    originalname: name,
    mimetype,
    size,
  }) as Express.Multer.File;

const expectAppError = (fn: () => void, code: ErrorCode) => {
  assert.throws(
    fn,
    (error: any) => error?.code === code,
    `Expected ${code}`
  );
};

const rejectedCode = (
  result: ReturnType<typeof validateAssetAppendFiles>
) => {
  assert.equal(result.allowed, false);
  return (result as { code?: string }).code;
};

test("create accepts files and at least one valid participant", () => {
  const participantIds = [participantA, participantB];

  assert.deepEqual(
    createProjectAssetSchema.parse({
      visibleToParticipants: JSON.stringify(participantIds),
    }),
    { visibleToParticipants: participantIds }
  );
  assert.doesNotThrow(() =>
    ProjectAssetValidator.validateFiles([
      file("brief.pdf", 1024),
      file("preview.png", 2048, "image/png"),
    ])
  );
  assert.doesNotThrow(() =>
    ProjectAssetValidator.validateParticipants(participantIds)
  );
});

test("non-creators cannot create, append files, or delete", () => {
  const service = source(
    "src/modules/execution/services/project-asset.service.ts"
  );
  const controller = source(
    "src/modules/execution/controllers/project-asset.controller.ts"
  );

  assert.match(
    service,
    /static async create\([\s\S]*?ensureProjectAssetManagement\(\s*projectId,\s*userId\s*\)/
  );
  assert.match(
    service,
    /static async addFiles\([\s\S]*?ensureProjectAssetManagement\(\s*projectId,\s*userId\s*\)/
  );
  assert.match(
    service,
    /static async delete\([\s\S]*?ensureProjectAssetManagement\(\s*projectId,\s*userId\s*\)/
  );
  assert.equal(
    service.match(/ensureProjectAssetManagement\(/g)?.length,
    3
  );
  assert.doesNotMatch(
    controller,
    /createdById\s*===|isProjectClient/
  );
});

test("invalid project and asset UUIDs are rejected", () => {
  assert.doesNotThrow(() =>
    ProjectAssetValidator.validateUUID(projectId, "project ID")
  );

  for (const invalid of [
    "",
    "not-a-uuid",
    null,
    "11111111-1111-4111-8111-11111111111g",
  ]) {
    expectAppError(
      () =>
        ProjectAssetValidator.validateUUID(
          invalid as string,
          "asset ID"
        ),
      ErrorCode.INVALID_PROJECT_ASSET
    );
  }
});

test("unsupported MIME types are rejected by the shared allowlist", () => {
  assert.equal(isAllowedAssetMimeType("application/pdf"), true);
  assert.equal(isAllowedAssetMimeType("image/png"), true);
  assert.equal(
    isAllowedAssetMimeType("application/x-msdownload"),
    false
  );
  assert.equal(
    (PROJECT_ASSET_ALLOWED_MIME_TYPES as readonly string[]).includes(
      "application/pdf"
    ),
    true
  );

  const middleware = source(
    "src/modules/execution/middleware/project-asset-upload.middleware.ts"
  );
  assert.match(
    middleware,
    /isAllowedAssetMimeType\(\s*file\.mimetype\s*\)/
  );
});

test("files over 100 MB are rejected", () => {
  assert.equal(
    PROJECT_ASSET_MAX_FILE_BYTES,
    100 * 1024 * 1024
  );
  assert.deepEqual(
    validateAssetAppendFiles([], [
      file("at-limit.bin", PROJECT_ASSET_MAX_FILE_BYTES),
    ]),
    { allowed: true }
  );
  expectAppError(
    () =>
      ProjectAssetValidator.validateFiles([
        file(
          "too-large.bin",
          PROJECT_ASSET_MAX_FILE_BYTES + 1
        ),
      ]),
    ErrorCode.INVALID_PROJECT_ASSET
  );
  assert.equal(
    rejectedCode(
      validateAssetAppendFiles([], [
        file(
          "too-large.bin",
          PROJECT_ASSET_MAX_FILE_BYTES + 1
        ),
      ])
    ),
    "SIZE"
  );

  const middleware = source(
    "src/modules/execution/middleware/project-asset-upload.middleware.ts"
  );
  assert.ok(
    middleware.includes(
      "fileSize: PROJECT_ASSET_MAX_FILE_BYTES"
    )
  );
});

test("more than 20 files are rejected", () => {
  const tooMany = Array.from(
    { length: PROJECT_ASSET_MAX_FILES + 1 },
    (_, index) => file(`file-${index}.pdf`, 1)
  );

  expectAppError(
    () => ProjectAssetValidator.validateFiles(tooMany),
    ErrorCode.INVALID_PROJECT_ASSET
  );
  assert.equal(
    rejectedCode(validateAssetAppendFiles([], tooMany)),
    "COUNT"
  );
  assert.equal(PROJECT_ASSET_MAX_FILES, 20);
});

test("duplicate filenames in one batch are rejected", () => {
  expectAppError(
    () =>
      ProjectAssetValidator.validateFiles([
        file("SAME.txt", 10, "text/plain"),
        file("SAME.txt", 10, "text/plain"),
      ]),
    ErrorCode.DUPLICATE_PROJECT_ASSET_FILE
  );
  assert.equal(
    rejectedCode(
      validateAssetAppendFiles([], [
        file("SAME.txt", 10, "text/plain"),
        file("SAME.txt", 10, "text/plain"),
      ])
    ),
    "DUPLICATE"
  );
});

test("empty, duplicate, and invalid participant lists are rejected", () => {
  assert.throws(() =>
    createProjectAssetSchema.parse({
      visibleToParticipants: [],
    })
  );
  expectAppError(
    () => ProjectAssetValidator.validateParticipants([]),
    ErrorCode.INVALID_PROJECT_ASSET
  );
  expectAppError(
    () =>
      ProjectAssetValidator.validateParticipants([
        "not-a-uuid",
      ]),
    ErrorCode.INVALID_PROJECT_ASSET
  );
  expectAppError(
    () =>
      ProjectAssetValidator.validateParticipants([
        participantA,
        participantA,
      ]),
    ErrorCode.DUPLICATE_PROJECT_ASSET_PARTICIPANT
  );
});

test("cross-project participants are rejected by project-scoped lookup", () => {
  const service = source(
    "src/modules/execution/services/project-asset.service.ts"
  );
  const executionRepository = source(
    "src/modules/execution/repositories/execution.repository.ts"
  );

  assert.match(
    service,
    /ExecutionRepository\.findAgreementParticipantsByIds\(\s*tx,\s*projectId,\s*participantIds\s*\)/
  );
  assert.ok(
    service.includes(
      "if (participants.length !== participantIds.length)"
    )
  );
  assert.match(
    executionRepository,
    /static findAgreementParticipantsByIds\(/
  );
  assert.match(
    executionRepository,
    /agreement:\s*\{\s*projectId,?\s*\}/
  );
});

test("client list uses all non-deleted project assets", () => {
  const service = source(
    "src/modules/execution/services/project-asset.service.ts"
  );
  const creatorIndex = service.indexOf(
    "const isCreator = project.createdById === userId;"
  );
  const participantIndex = service.indexOf(
    "const participant = await prisma.$transaction((tx) =>",
    creatorIndex + 1
  );
  const creatorBranch = service.slice(
    creatorIndex,
    participantIndex
  );

  assert.ok(creatorBranch.includes("if (isCreator) {"));
  assert.ok(
    creatorBranch.includes(
      "ProjectAssetRepository.findProjectAssets(projectId)"
    )
  );
  assert.doesNotMatch(
    creatorBranch,
    /ProjectAssetRepository\.findVisibleAssets/
  );

  const repository = source(
    "src/modules/execution/repositories/project-asset.repository.ts"
  );
  assert.match(
    repository,
    /static findProjectAssets\([\s\S]*?deletedAt: null/
  );
});

test("professional list uses only visible project assets", () => {
  const service = source(
    "src/modules/execution/services/project-asset.service.ts"
  );
  const visibleCallIndex = service.indexOf(
    "ProjectAssetRepository.findVisibleAssets("
  );
  assert.ok(visibleCallIndex >= 0);
  assert.match(
    service.slice(visibleCallIndex),
    /ProjectAssetRepository\.findVisibleAssets\(\s*projectId,\s*participant\.id\s*\)/
  );

  const repository = source(
    "src/modules/execution/repositories/project-asset.repository.ts"
  );
  assert.ok(
    repository.includes("static findVisibleAssets(")
  );
  assert.ok(
    repository.includes(
      "visibleToParticipants: { some: { agreementParticipantId, },"
    )
  );
});

test("hidden asset detail is denied while visible detail is allowed", () => {
  assert.equal(
    canViewAsset([participantA, participantB], participantB),
    true
  );
  assert.equal(
    canViewAsset([participantA], participantB),
    false
  );
  assert.equal(canViewAsset([participantA], null), false);

  const service = source(
    "src/modules/execution/services/project-asset.service.ts"
  );
  assert.match(
    service,
    /if \(\s*!canViewAsset\(\s*visibleParticipantIds,\s*participant\.id\s*\)\s*\)/
  );
  assert.ok(service.includes("getAuthorizedAsset("));
  assert.ok(
    service.includes("ProjectAssetMapper.toResponse(asset)")
  );
});

test("adding files appends metadata, audits, and invalidates after commit", () => {
  const persisted = buildAssetFilePersistenceData(
    {
      publicId: "strus/projects/assets/authenticated/file-1",
      url: "https://example.invalid/file",
      bytes: 1024,
      format: "pdf",
      resourceType: "raw",
    },
    file("report.pdf", 1024)
  );
  assert.equal(persisted.originalName, "report.pdf");
  assert.equal(persisted.size, 1024n);
  assert.equal(
    persisted.publicId,
    "strus/projects/assets/authenticated/file-1"
  );

  const service = source(
    "src/modules/execution/services/project-asset.service.ts"
  );
  const addFilesIndex = service.indexOf(
    "static async addFiles("
  );
  const deleteIndex = service.indexOf("static async delete(");
  const addFilesBody = service.slice(
    addFilesIndex,
    deleteIndex
  );

  assert.match(
    addFilesBody,
    /ProjectAssetValidator\.validateExistingAndIncomingFiles\(\s*asset\.files,\s*files\s*\)/
  );
  assert.ok(
    addFilesBody.includes(
      "buildAssetFilePersistenceData(upload, file)"
    )
  );
  assert.match(
    addFilesBody,
    /ProjectAssetRepository\.addFiles\(\s*tx,/
  );
  assert.ok(
    addFilesBody.includes(
      "action: ExecutionAuditAction.PROJECT_ASSET_UPDATED"
    )
  );
  assert.ok(
    addFilesBody.includes('operation: "FILES_ADDED"')
  );
  assert.doesNotMatch(
    addFilesBody,
    /replaceVisibility|createVisibility|deleteVisibility/
  );
  const transactionIndex = addFilesBody.indexOf(
    "await prisma.$transaction("
  );
  const invalidationIndex = addFilesBody.indexOf(
    "await ProjectAssetCache.invalidate(projectId)"
  );
  assert.ok(transactionIndex >= 0);
  assert.ok(invalidationIndex > transactionIndex);
});

test("append validation rejects duplicates against existing files and the 20-file cap", () => {
  const existing = Array.from(
    { length: PROJECT_ASSET_MAX_FILES - 1 },
    (_, index) => `existing-${index}.pdf`
  );

  assert.deepEqual(
    validateAssetAppendFiles(existing, [
      file("new.pdf", 10),
    ]),
    { allowed: true }
  );
  assert.equal(
    rejectedCode(
      validateAssetAppendFiles(["existing.pdf"], [
        file("existing.pdf", 10),
      ])
    ),
    "DUPLICATE"
  );
  assert.equal(
    rejectedCode(
      validateAssetAppendFiles(existing, [
        file("first.pdf", 10),
        file("second.pdf", 10),
      ])
    ),
    "COUNT"
  );
  assert.equal(
    rejectedCode(validateAssetAppendFiles([], [])),
    "EMPTY"
  );
});

test("delete is a soft delete with audit and cache retention of Cloudinary objects", () => {
  const service = source(
    "src/modules/execution/services/project-asset.service.ts"
  );
  const deleteBody = service.slice(
    service.indexOf("static async delete(")
  );

  assert.ok(
    deleteBody.includes(
      "ProjectAssetRepository.softDelete(tx, asset.id)"
    )
  );
  assert.ok(
    deleteBody.includes(
      "action: ExecutionAuditAction.PROJECT_ASSET_DELETED"
    )
  );
  assert.ok(
    deleteBody.includes(
      "await ProjectAssetCache.invalidate(projectId)"
    )
  );
  assert.doesNotMatch(
    deleteBody,
    /CloudinaryService\.delete\(/
  );
  assert.doesNotMatch(deleteBody, /replaceVisibility/);

  const transactionIndex = deleteBody.indexOf(
    "await prisma.$transaction("
  );
  const invalidationIndex = deleteBody.indexOf(
    "await ProjectAssetCache.invalidate(projectId)"
  );
  assert.ok(transactionIndex >= 0);
  assert.ok(invalidationIndex > transactionIndex);
  assert.equal(ExecutionAuditAction.PROJECT_ASSET_DELETED, "PROJECT_ASSET_DELETED");
});

test("new uploads are authenticated; signed access is authorized; legacy links remain public", () => {
  const accessPublicId = `${PROJECT_ASSET_AUTHENTICATED_FOLDER}/server-generated-id`;
  assert.equal(PROJECT_ASSET_AUTHENTICATED_FOLDER, "strus/projects/assets/authenticated");
  assert.equal(PROJECT_ASSET_SIGNED_URL_TTL_SECONDS, 300);
  assert.equal(getAssetDeliveryMode(accessPublicId), "authenticated");
  assert.equal(
    getAssetDeliveryMode("strus/projects/assets/legacy-id"),
    "public"
  );
  assert.equal(sanitizeAssetFileName("../../report.pdf"), "....report.pdf");

  const service = source(
    "src/modules/execution/services/project-asset.service.ts"
  );
  const cloudinary = source(
    "src/core/storage/cloudinary.service.ts"
  );
  const cloudinaryAccess = source(
    "src/core/storage/cloudinary-access.ts"
  );
  const routes = source(
    "src/modules/execution/routes/execution.routes.ts"
  );
  const controller = source(
    "src/modules/execution/controllers/project-asset.controller.ts"
  );
  const mapper = source(
    "src/modules/execution/mappers/project-asset.mapper.ts"
  );
  const workflow = source(
    "src/modules/execution/utils/asset-workflow.ts"
  );

  assert.ok(service.includes("folder: PROJECT_ASSET_AUTHENTICATED_FOLDER"));
  assert.ok(service.includes("publicId: randomUUID()"));
  assert.ok(service.includes('type: "authenticated"'));
  assert.ok(service.includes("getAuthorizedAsset("));
  assert.ok(
    service.includes(
      'getAssetDeliveryMode(file.publicId) === "authenticated" ? "authenticated" : "upload"'
    )
  );
  assert.ok(
    service.includes("CloudinaryService.createSignedAccessUrl(")
  );
  assert.ok(
    service.includes(
      "expiresInSeconds: PROJECT_ASSET_SIGNED_URL_TTL_SECONDS"
    )
  );
  assert.doesNotMatch(service, /replaceVisibility/);

  assert.ok(cloudinary.includes('type?: "upload" | "authenticated"'));
  assert.ok(cloudinary.includes('type: options.type ?? "upload"'));
  assert.ok(cloudinaryAccess.includes("sign_url: true"));
  assert.ok(cloudinaryAccess.includes("auth_token"));
  assert.doesNotMatch(cloudinaryAccess, /expires_at:/);

  // The signed-access route is registered before the generic detail route.
  const accessPath =
    '"/projects/:projectId/assets/:assetId/files/:fileId/access-url"';
  const detailPath =
    '"/projects/:projectId/assets/:assetId"';
  const accessIndex = routes.indexOf(accessPath);
  const detailIndex = routes.indexOf(detailPath);
  assert.ok(accessIndex >= 0, "signed-access route is registered");
  assert.ok(
    detailIndex > accessIndex,
    "signed-access route is registered before generic detail route"
  );
  assert.ok(
    routes.includes("ProjectAssetController.getFileAccessUrl")
  );
  assert.doesNotMatch(
    routes,
    /router\.(patch|put)\(\s*"\/projects\/:projectId\/assets/
  );
  assert.match(
    controller,
    /ProjectAssetService\.getFileAccessUrl\(\s*req\.params\.projectId,\s*req\.params\.assetId,\s*req\.params\.fileId,\s*req\.user\.id\s*\)/
  );

  assert.ok(mapper.includes("deliveryMode:"));
  assert.doesNotMatch(mapper, /url: file\.url|publicId: file\.publicId/);
  assert.ok(
    workflow.includes(
      "Legacy assets were uploaded under `strus/projects/assets` with public"
    )
  );
  assert.ok(
    workflow.includes("do not change it without a migration plan")
  );

  const mapped = ProjectAssetMapper.toResponse({
    id: assetId,
    projectId,
    createdById: "client_1",
    createdAt: startedAtForMapper(),
    updatedAt: startedAtForMapper(),
    files: [
      {
        id: "file-1",
        publicId: accessPublicId,
        originalName: "report.pdf",
        mimeType: "application/pdf",
        extension: "pdf",
        size: 10,
        uploadedAt: startedAtForMapper(),
        url: "https://example.invalid/permanent",
      },
    ],
  } as any);

  assert.equal(mapped.files[0].deliveryMode, "authenticated");
  assert.equal("url" in mapped.files[0], false);
  assert.equal("publicId" in mapped.files[0], false);
});

function startedAtForMapper() {
  return new Date("2026-11-28T12:00:00.000Z");
}
