import { useQuery } from '@tanstack/react-query';
import { executionService } from '../api/execution.service';

export const executionKeys = {
  all: (projectId: string) => ['execution', projectId] as const,
  plan: (projectId: string) => [...executionKeys.all(projectId), 'plan'] as const,
  assets: (projectId: string) => [...executionKeys.all(projectId), 'assets'] as const,
  asset: (projectId: string, assetId: string) =>
    [...executionKeys.assets(projectId), assetId] as const,
  audits: (projectId: string) => [...executionKeys.all(projectId), 'audits'] as const,
  extensions: (projectId: string, milestoneId: string) =>
    [...executionKeys.plan(projectId), milestoneId, 'extensions'] as const,
  submissions: (milestoneId: string) =>
    ['execution', 'submissions', milestoneId] as const,
  submissionsAll: () => ['execution', 'submissions'] as const,
  revisions: (milestoneId: string) =>
    ['execution', 'revisions', milestoneId] as const,
  revisionsAll: () => ['execution', 'revisions'] as const,
};

const shouldRetry = (failureCount: number, error: any) => {
  if (error?.code === 'AGREEMENT_NOT_FOUND') return false;
  if ([400, 403, 404].includes(error?.response?.status)) return false;
  return failureCount < 2;
};

export const useExecutionPlan = (projectId: string, setupStage?: string) => {
  return useQuery({
    queryKey: executionKeys.plan(projectId),
    queryFn: async () => {
      const res = await executionService.getExecutionPlan(projectId);
      return res.data;
    },
    enabled:
      !!projectId &&
      !!setupStage &&
      setupStage !== 'PROJECT_CREATED' &&
      setupStage !== 'AGREEMENT_COMPLETED',
    retry: shouldRetry,
  });
};

export const useProjectAssets = (projectId: string, enabled = true) => {
  return useQuery({
    queryKey: executionKeys.assets(projectId),
    queryFn: async () => (await executionService.getAssets(projectId)).data,
    enabled: !!projectId && enabled,
    retry: shouldRetry,
  });
};

export const useProjectAsset = (
  projectId: string,
  assetId: string,
  enabled = true
) => {
  return useQuery({
    queryKey: executionKeys.asset(projectId, assetId),
    queryFn: async () =>
      (await executionService.getAsset(projectId, assetId)).data,
    enabled: !!projectId && !!assetId && enabled,
    retry: shouldRetry,
  });
};

export const useMilestoneExtensions = (
  projectId: string,
  milestoneId: string,
  enabled = true
) => {
  return useQuery({
    queryKey: executionKeys.extensions(projectId, milestoneId),
    queryFn: async () =>
      (await executionService.getMilestoneExtensions(projectId, milestoneId))
        .data,
    enabled: !!projectId && !!milestoneId && enabled,
    retry: shouldRetry,
  });
};

export const useProjectAudits = (projectId: string, enabled = true) => {
  return useQuery({
    queryKey: executionKeys.audits(projectId),
    queryFn: async () => (await executionService.getAudits(projectId)).data,
    enabled: !!projectId && enabled,
    retry: shouldRetry,
  });
};

export const useMilestoneSubmissions = (
  milestoneId: string,
  enabled = true
) => {
  return useQuery({
    queryKey: executionKeys.submissions(milestoneId),
    queryFn: async () =>
      (await executionService.getMilestoneSubmissions(milestoneId)).data,
    enabled: !!milestoneId && enabled,
    retry: shouldRetry,
  });
};

export const useMilestoneRevisions = (
  milestoneId: string,
  enabled = true
) => {
  return useQuery({
    queryKey: executionKeys.revisions(milestoneId),
    queryFn: async () =>
      (await executionService.getMilestoneRevisions(milestoneId)).data,
    enabled: !!milestoneId && enabled,
    retry: shouldRetry,
  });
};
