import { useMutation, useQueryClient } from '@tanstack/react-query';
import { executionService } from '../api/execution.service';
import { executionKeys } from './useExecutionQueries';
import { projectQueryKeys } from '../../project/hooks/useProjectQueries';
import { invalidateDashboardEventQueries } from '../../events/hooks/useEvents';
import type { CreateExecutionPlanDto } from '../types/execution.types';

const useInvalidateExecution = (projectId: string) => {
  const queryClient = useQueryClient();
  return (includeProject = false) => {
    queryClient.invalidateQueries({ queryKey: executionKeys.all(projectId) });
    queryClient.invalidateQueries({ queryKey: executionKeys.submissionsAll() });
    queryClient.invalidateQueries({ queryKey: executionKeys.revisionsAll() });
    invalidateDashboardEventQueries(queryClient);
    if (includeProject) {
      queryClient.invalidateQueries({
        queryKey: projectQueryKeys.detail(projectId),
      });
    }
  };
};

export const useCreateExecutionPlan = (projectId: string) => {
  const invalidate = useInvalidateExecution(projectId);
  return useMutation({
    mutationFn: (dto: CreateExecutionPlanDto) =>
      executionService.createExecutionPlan(projectId, dto),
    onSuccess: () => invalidate(true),
  });
};

export const useUpdateExecutionPlan = (projectId: string) => {
  const invalidate = useInvalidateExecution(projectId);
  return useMutation({
    mutationFn: (dto: CreateExecutionPlanDto) =>
      executionService.updateExecutionPlan(projectId, dto),
    onSuccess: () => invalidate(true),
  });
};

export const useDeleteExecutionPlan = (projectId: string) => {
  const invalidate = useInvalidateExecution(projectId);
  return useMutation({
    mutationFn: () => executionService.deleteExecutionPlan(projectId),
    onSuccess: () => invalidate(true),
  });
};

export const useCreateAsset = (projectId: string) => {
  const invalidate = useInvalidateExecution(projectId);
  return useMutation({
    mutationFn: ({
      files,
      participantIds,
    }: {
      files: File[];
      participantIds: string[];
    }) => executionService.createAsset(projectId, files, participantIds),
    onSuccess: () => invalidate(),
  });
};

export const useAddAssetFiles = (projectId: string) => {
  const invalidate = useInvalidateExecution(projectId);
  return useMutation({
    mutationFn: ({
      assetId,
      files,
    }: {
      assetId: string;
      files: File[];
    }) => executionService.addAssetFiles(projectId, assetId, files),
    onSuccess: () => invalidate(),
  });
};

export const useDeleteAsset = (projectId: string) => {
  const invalidate = useInvalidateExecution(projectId);
  return useMutation({
    mutationFn: (assetId: string) =>
      executionService.deleteAsset(projectId, assetId),
    onSuccess: () => invalidate(),
  });
};

const useInvalidateMilestone = (projectId: string, milestoneId: string) => {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({
      queryKey: executionKeys.submissions(milestoneId),
    });
    queryClient.invalidateQueries({
      queryKey: executionKeys.revisions(milestoneId),
    });
    queryClient.invalidateQueries({
      queryKey: executionKeys.extensions(projectId, milestoneId),
    });
    queryClient.invalidateQueries({ queryKey: executionKeys.plan(projectId) });
    queryClient.invalidateQueries({ queryKey: executionKeys.audits(projectId) });
    queryClient.invalidateQueries({
      queryKey: projectQueryKeys.detail(projectId),
    });
    invalidateDashboardEventQueries(queryClient);
  };
};

export const useSubmitWork = (projectId: string, milestoneId: string) => {
  const invalidate = useInvalidateMilestone(projectId, milestoneId);
  return useMutation({
    mutationFn: ({
      content,
      files,
      onUploadProgress,
    }: {
      content: string;
      files: File[];
      onUploadProgress?: (event: { loaded: number; total?: number }) => void;
    }) => executionService.submitWork(milestoneId, content, files, onUploadProgress),
    onSuccess: invalidate,
  });
};

export const useApproveSubmission = (projectId: string, milestoneId: string) => {
  const invalidate = useInvalidateMilestone(projectId, milestoneId);
  return useMutation({
    mutationFn: ({
      submissionId,
      content,
    }: {
      submissionId: string;
      content?: string;
    }) => executionService.approveSubmission(submissionId, content),
    onSuccess: invalidate,
  });
};

export const useRequestRevision = (projectId: string, milestoneId: string) => {
  const invalidate = useInvalidateMilestone(projectId, milestoneId);
  return useMutation({
    mutationFn: ({
      submissionId,
      content,
    }: {
      submissionId: string;
      content: string;
    }) => executionService.requestRevision(submissionId, content),
    onSuccess: invalidate,
  });
};

export const useGrantExtension = (projectId: string, milestoneId: string) => {
  const invalidate = useInvalidateMilestone(projectId, milestoneId);
  return useMutation({
    mutationFn: ({
      daysAdded,
      reason,
    }: {
      daysAdded: number;
      reason: string;
    }) =>
      executionService.grantExtension(
        projectId,
        milestoneId,
        daysAdded,
        reason
      ),
    onSuccess: invalidate,
  });
};
