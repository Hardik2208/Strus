import { z } from "zod";

import { COMMUNICATION_CONSTANTS } from "../constants/communication.constants.js";

export const getConversationMessagesSchema = z.object({
  conversationId: z.uuid(),

  cursor: z
    .coerce
    .number()
    .int()
    .min(1)
    .optional(),

  limit: z
    .coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(COMMUNICATION_CONSTANTS.PAGINATION.DEFAULT_LIMIT),
});

export type GetConversationMessagesDto = z.infer<
  typeof getConversationMessagesSchema
>;