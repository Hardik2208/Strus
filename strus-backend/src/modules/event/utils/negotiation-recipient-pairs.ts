export interface NegotiationExpiredRecipients {
  clientRecipientIds: string[];
  professionalRecipientIds: string[];
}

/**
 * Expired negotiations notify both sides: the professional who missed the
 * response deadline and the client who must choose the next escalation.
 */
export function buildNegotiationExpiredRecipients(
  clientUserId: string,
  professionalUserId: string
): NegotiationExpiredRecipients {
  const clientRecipientIds = [clientUserId];
  const professionalRecipientIds = [professionalUserId];

  return {
    clientRecipientIds:
      professionalUserId === clientUserId
        ? []
        : clientRecipientIds,
    professionalRecipientIds:
      professionalUserId === clientUserId
        ? []
        : professionalRecipientIds,
  };
}
