/**
 * Pure/static UX-contract checks for Execution Module Part 4.
 * These are NOT component interaction tests and NOT live API/DB/Cloudinary tests.
 * Static checks read source files with readFileSync; no runtime services are used.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  ASSET_ALLOWED_MIME_TYPES,
  ASSET_FILE_ACCEPT,
  ASSET_MAX_FILES,
  ASSET_MAX_FILE_BYTES,
  validateAssetFiles,
} from '../src/features/execution/utils/asset-validation';
import {
  EXTENSION_REASON_MAX_LENGTH,
  EXTENSION_REASON_MIN_LENGTH,
  validateExtensionInput,
} from '../src/features/execution/utils/extension-validation';

const readSource = (relativePath: string) =>
  readFileSync(new URL(`../src/${relativePath}`, import.meta.url), 'utf8');

const assetFile = (name: string, size: number, type = 'application/pdf') =>
  ({ name, size, type, lastModified: 1 }) as File;

test('validateExtensionInput accepts a positive integer and a valid reason', () => {
  assert.equal(EXTENSION_REASON_MIN_LENGTH, 10);
  assert.equal(EXTENSION_REASON_MAX_LENGTH, 5000);

  assert.deepEqual(
    validateExtensionInput(3, 'Additional time needed for client review.'),
    []
  );
  assert.deepEqual(
    validateExtensionInput('7', '  Approved by the client this morning.  '),
    []
  );
  assert.deepEqual(
    validateExtensionInput(1, 'x'.repeat(EXTENSION_REASON_MIN_LENGTH)),
    []
  );
  assert.deepEqual(
    validateExtensionInput(2, 'y'.repeat(EXTENSION_REASON_MAX_LENGTH)),
    []
  );
});

test('validateExtensionInput rejects zero, fractional, short and long inputs', () => {
  const validReason = 'A valid reason with enough characters.';

  for (const invalidDays of [0, -2, 1.5, 'abc']) {
    const errors = validateExtensionInput(invalidDays, validReason);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /positive whole number/);
  }

  const shortErrors = validateExtensionInput(3, 'Too short');
  assert.equal(shortErrors.length, 1);
  assert.match(shortErrors[0], /at least 10 characters/);

  const longErrors = validateExtensionInput(
    3,
    'z'.repeat(EXTENSION_REASON_MAX_LENGTH + 1)
  );
  assert.equal(longErrors.length, 1);
  assert.match(longErrors[0], /must not exceed 5000 characters/);

  assert.equal(validateExtensionInput(0, 'Too short').length, 2);
});

test('extension history GET and grant POST use the single backend contracts', () => {
  const service = readSource('features/execution/api/execution.service.ts');
  const queries = readSource('features/execution/hooks/useExecutionQueries.ts');
  const mutations = readSource(
    'features/execution/hooks/useExecutionMutations.ts'
  );

  assert.match(
    service,
    /getMilestoneExtensions\(projectId: string, milestoneId: string\)[\s\S]*?apiClient\.get[\s\S]*?\/execution\/projects\/\$\{projectId\}\/milestones\/\$\{milestoneId\}\/extensions/
  );
  assert.match(
    service,
    /grantExtension\([\s\S]*?apiClient\.post[\s\S]*?\/execution\/projects\/\$\{projectId\}\/milestone-extensions/
  );
  assert.match(service, /\{ milestoneId, daysAdded, reason \}/);
  assert.equal(service.match(/\/milestone-extensions/g)?.length ?? 0, 1);
  assert.doesNotMatch(service, /\/milestone-extensions\//);

  assert.match(queries, /extensions: \(projectId: string, milestoneId: string\)/);
  assert.match(queries, /useMilestoneExtensions/);
  assert.match(mutations, /executionKeys\.extensions\(projectId, milestoneId\)/);
  assert.match(mutations, /useGrantExtension[\s\S]*?onSuccess: invalidate/);
  assert.match(mutations, /useCreateAsset[\s\S]*?onSuccess: \(\) => invalidate\(\)/);
  assert.match(mutations, /useAddAssetFiles[\s\S]*?onSuccess: \(\) => invalidate\(\)/);
  assert.match(mutations, /useDeleteAsset[\s\S]*?onSuccess: \(\) => invalidate\(\)/);
});

test('effective deadline is backend data, not a frontend calculation', () => {
  const card = readSource(
    'features/execution/components/MilestoneExecutionCard.tsx'
  );
  const delivery = readSource(
    'features/execution/components/MilestoneDeliveryPanel.tsx'
  );
  const history = readSource(
    'features/execution/components/SubmissionHistory.tsx'
  );
  const types = readSource('features/execution/types/execution.types.ts');
  const service = readSource('features/execution/api/execution.service.ts');

  assert.match(card, /formatDate\(milestone\.effectiveDeadline\)/);
  assert.match(types, /effectiveDeadline\?: string \| null;/);
  assert.match(history, /submission\.timing/);

  const deadlineSources = [card, delivery, history, types, service].join('\n');
  assert.doesNotMatch(
    deadlineSources,
    /calculateDeadline|milestone-deadline|addDays\(|setDate\(/
  );
  assert.doesNotMatch(card, /calculateDeadline/);
});

test('validateAssetFiles enforces count, size, MIME allowlist and duplicate names', () => {
  assert.equal(ASSET_MAX_FILES, 20);
  assert.equal(ASSET_MAX_FILE_BYTES, 100 * 1024 * 1024);
  assert.ok(ASSET_ALLOWED_MIME_TYPES.some((type) => type === 'application/pdf'));
  assert.match(ASSET_FILE_ACCEPT, /application\/pdf/);

  const twentyFiles = Array.from({ length: ASSET_MAX_FILES }, (_, index) =>
    assetFile(`asset-${index}.pdf`, 1024)
  );
  assert.deepEqual(validateAssetFiles(twentyFiles), []);

  const tooMany = [
    ...twentyFiles,
    assetFile('asset-20.pdf', 1024),
  ];
  assert.ok(
    validateAssetFiles(tooMany).some((error) => error.includes('20 files'))
  );

  assert.deepEqual(
    validateAssetFiles([assetFile('at-limit.pdf', ASSET_MAX_FILE_BYTES)]),
    []
  );
  assert.ok(
    validateAssetFiles([
      assetFile('huge.pdf', ASSET_MAX_FILE_BYTES + 1),
    ]).some((error) => error.includes('100 MB'))
  );

  assert.ok(
    validateAssetFiles([
      assetFile('bad.exe', 1024, 'application/x-msdownload'),
    ]).some((error) => error.includes('Unsupported file type'))
  );

  assert.ok(
    validateAssetFiles([
      assetFile('same.pdf', 1024),
      assetFile('same.pdf', 2048),
    ]).some((error) => error.includes('Duplicate file'))
  );
  assert.ok(
    validateAssetFiles([assetFile('same.pdf', 1024)], ['same.pdf']).some(
      (error) => error.includes('Duplicate file')
    )
  );
});

test('asset files open through the authorized signed URL, not a direct href', () => {
  const panel = readSource(
    'features/execution/components/ProjectAssetsPanel.tsx'
  );

  assert.doesNotMatch(panel, /href=\{\s*file\.url\s*\}/);
  assert.doesNotMatch(panel, /file\.url/);
  assert.match(panel, /executionService\.getAssetFileAccessUrl\(/);
  assert.match(panel, /openSafeUrl\(response\.data\.url/);
  assert.match(panel, /handleOpenAssetFile/);
});

test('asset deletion uses AssetDeleteDialog with Modal instead of window.confirm', () => {
  const panel = readSource(
    'features/execution/components/ProjectAssetsPanel.tsx'
  );
  const dialog = readSource(
    'features/execution/components/AssetDeleteDialog.tsx'
  );

  assert.match(panel, /<AssetDeleteDialog\b/);
  assert.match(panel, /onConfirm=\{handleDelete\}/);
  assert.doesNotMatch(panel, /window\.confirm/);
  assert.match(dialog, /import \{ Modal \}/);
  assert.match(dialog, /<Modal\b/);
  assert.match(dialog, /Cancel/);
  assert.match(dialog, /Delete asset/);
});

test('frontend has no asset visibility update API, PATCH route or edit control', () => {
  const service = readSource('features/execution/api/execution.service.ts');
  const types = readSource('features/execution/types/execution.types.ts');
  const panel = readSource(
    'features/execution/components/ProjectAssetsPanel.tsx'
  );

  const visibilityUpdate =
    /\b(update|set|change|edit)[A-Za-z]*[Vv]isibility\b|\b[Vv]isibility[A-Za-z]*(Update|Patch)\b/;
  for (const [label, source] of [
    ['execution.service.ts', service],
    ['execution.types.ts', types],
    ['ProjectAssetsPanel.tsx', panel],
  ] as const) {
    assert.doesNotMatch(source, visibilityUpdate, label);
  }

  assert.doesNotMatch(
    service,
    /apiClient\.patch[^\n]*\s*`\/execution\/projects\/\$\{projectId\}\/assets/
  );
  assert.doesNotMatch(panel, /apiClient\.patch/);
  assert.match(panel, /Visibility is fixed at creation/);
});
