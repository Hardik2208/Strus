export const communicationRootKey = ['communication'] as const;

export const workspaceConversationKey = (workspaceId: string) =>
  [...communicationRootKey, 'workspace', workspaceId] as const;

export const workspaceMessagesKey = (
  workspaceId: string,
  conversationId: string
) =>
  [
    ...workspaceConversationKey(workspaceId),
    'messages',
    conversationId,
  ] as const;

export const projectConversationKey = (projectId: string) =>
  [...communicationRootKey, 'project', projectId] as const;

export const projectMessagesKey = (
  projectId: string,
  conversationId: string
) =>
  [
    ...projectConversationKey(projectId),
    'messages',
    conversationId,
  ] as const;

export const workspaceMemberRolesKey = (
  workspaceId: string,
  memberRole: string
) =>
  [
    ...communicationRootKey,
    'workspace-member-roles',
    workspaceId,
    memberRole,
  ] as const;

export const readReceiptsRootKey = [
  ...communicationRootKey,
  'read-receipts',
] as const;

export const readReceiptsKey = (messageId: string) =>
  [...readReceiptsRootKey, messageId] as const;
