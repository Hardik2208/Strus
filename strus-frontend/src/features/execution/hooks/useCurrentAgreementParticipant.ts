import { useMemo } from 'react';

import { useAgreementParticipants } from '../../agreement/hooks/useAgreementQueries';
import { useAuthStore } from '../../auth/store/auth.store';
import type { AgreementParticipant } from '../../agreement/types/agreement.types';

/**
 * Resolves the signed-in professional's agreement participant record from the
 * actual participant response. The backend mapper currently omits top-level
 * `userId` on some responses, so nested `user.id` is used as the fallback.
 */
export const useCurrentAgreementParticipant = (
  projectId: string,
  setupStage?: string
) => {
  const { user } = useAuthStore();
  const participantsQuery = useAgreementParticipants(projectId, setupStage);

  const participant = useMemo<AgreementParticipant | undefined>(
    () =>
      (participantsQuery.data?.participants ?? []).find(
        (candidate) =>
          (candidate.userId ?? candidate.user?.id) !== undefined &&
          (candidate.userId ?? candidate.user?.id) === user?.id
      ),
    [participantsQuery.data, user?.id]
  );

  return {
    participant,
    participantId: participant?.id ?? null,
    isLoading: participantsQuery.isLoading,
    isError: participantsQuery.isError,
    refetch: participantsQuery.refetch,
  };
};
