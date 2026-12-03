import type { AxiosProgressEvent } from 'axios';
import { apiClient } from '../../../lib/api/api-client';
import type { ApiSuccess } from '../../../lib/api/api-error';
import type {
  Milestone,
  CreateExecutionPlanDto,
  ProjectAsset,
  Submission,
  RevisionRequest,
  ExecutionAudit,
  MilestoneExtension,
  AssetAccessUrl,
} from '../types/execution.types';

/**
 * Contract source: strus-backend/src/modules/execution/routes/execution.routes.ts
 * and submission.routes.ts (mounted at /api/v1/execution).
 *
 * Multipart field names are intentional: assets use `files` +
 * `visibleToParticipants`, submissions use `attachments`.
 */
export const executionService = {
  getExecutionPlan(projectId: string) {
    return apiClient.get<any, ApiSuccess<Milestone[]>>(
      `/execution/projects/${projectId}/execution-plan`
    );
  },

  createExecutionPlan(projectId: string, dto: CreateExecutionPlanDto) {
    return apiClient.post<any, ApiSuccess<Milestone[]>>(
      `/execution/projects/${projectId}/execution-plan`,
      dto
    );
  },

  updateExecutionPlan(projectId: string, dto: CreateExecutionPlanDto) {
    return apiClient.patch<any, ApiSuccess<Milestone[]>>(
      `/execution/projects/${projectId}/execution-plan`,
      dto
    );
  },

  deleteExecutionPlan(projectId: string) {
    return apiClient.delete<any, ApiSuccess<unknown>>(
      `/execution/projects/${projectId}/execution-plan`
    );
  },

  getAssets(projectId: string) {
    return apiClient.get<any, ApiSuccess<ProjectAsset[]>>(
      `/execution/projects/${projectId}/assets`
    );
  },

  getAsset(projectId: string, assetId: string) {
    return apiClient.get<any, ApiSuccess<ProjectAsset>>(
      `/execution/projects/${projectId}/assets/${assetId}`
    );
  },

  /**
   * The backend DTO accepts repeated `visibleToParticipants` form fields.
   * Do not set Content-Type manually — the api client clears it for FormData
   * so the browser can supply the multipart boundary.
   */
  createAsset(projectId: string, files: File[], participantIds: string[]) {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    participantIds.forEach((id) => form.append('visibleToParticipants', id));
    return apiClient.post<any, ApiSuccess<ProjectAsset>>(
      `/execution/projects/${projectId}/assets`,
      form
    );
  },

  addAssetFiles(projectId: string, assetId: string, files: File[]) {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    return apiClient.post<any, ApiSuccess<ProjectAsset>>(
      `/execution/projects/${projectId}/assets/${assetId}/files`,
      form
    );
  },

  /**
   * Asset files are uploaded as authenticated Cloudinary resources. The
   * permanent URL is never returned; this endpoint authorizes the viewer
   * first and then returns a five-minute signed URL.
   */
  getAssetFileAccessUrl(
    projectId: string,
    assetId: string,
    fileId: string
  ) {
    return apiClient.get<any, ApiSuccess<AssetAccessUrl>>(
      `/execution/projects/${projectId}/assets/${assetId}/files/${fileId}/access-url`
    );
  },

  deleteAsset(projectId: string, assetId: string) {
    return apiClient.delete<any, ApiSuccess<unknown>>(
      `/execution/projects/${projectId}/assets/${assetId}`
    );
  },

  getMilestoneSubmissions(milestoneId: string) {
    return apiClient.get<any, ApiSuccess<Submission[]>>(
      `/execution/milestones/${milestoneId}/submissions`
    );
  },

  getMilestoneRevisions(milestoneId: string) {
    return apiClient.get<any, ApiSuccess<RevisionRequest[]>>(
      `/execution/milestones/${milestoneId}/revisions`
    );
  },

  getSubmissionAttachmentUrl(
    submissionId: string,
    attachmentId: string
  ) {
    return apiClient.get<
      any,
      ApiSuccess<{ url: string; expiresInSeconds: number }>
    >(
      `/execution/submissions/${submissionId}/attachments/${attachmentId}`
    );
  },

  /** Multipart field must be `attachments` (see submission-upload.middleware.ts). */
  submitWork(
    milestoneId: string,
    content: string,
    files: File[],
    onUploadProgress?: (event: AxiosProgressEvent) => void
  ) {
    const form = new FormData();
    if (content.trim()) form.append('content', content.trim());
    files.forEach((file) => form.append('attachments', file));
    return apiClient.post<any, ApiSuccess<Submission>>(
      `/execution/milestones/${milestoneId}/submissions`,
      form,
      { onUploadProgress }
    );
  },

  approveSubmission(submissionId: string, content?: string) {
    return apiClient.patch<any, ApiSuccess<Submission>>(
      `/execution/submissions/${submissionId}/approve`,
      { content }
    );
  },

  requestRevision(submissionId: string, content: string) {
    return apiClient.patch<any, ApiSuccess<unknown>>(
      `/execution/submissions/${submissionId}/request-revision`,
      { content }
    );
  },

  grantExtension(
    projectId: string,
    milestoneId: string,
    daysAdded: number,
    reason: string
  ) {
    return apiClient.post<any, ApiSuccess<MilestoneExtension>>(
      `/execution/projects/${projectId}/milestone-extensions`,
      { milestoneId, daysAdded, reason }
    );
  },

  getMilestoneExtensions(projectId: string, milestoneId: string) {
    return apiClient.get<any, ApiSuccess<MilestoneExtension[]>>(
      `/execution/projects/${projectId}/milestones/${milestoneId}/extensions`
    );
  },

  getAudits(projectId: string) {
    return apiClient.get<any, ApiSuccess<ExecutionAudit[]>>(
      `/execution/projects/${projectId}/audits`
    );
  },
};
