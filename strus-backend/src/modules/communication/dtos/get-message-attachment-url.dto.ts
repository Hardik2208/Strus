import { z } from "zod";

export const getMessageAttachmentUrlSchema = z.object({
  messageId: z.uuid(),
  attachmentId: z.uuid(),
});

export type GetMessageAttachmentUrlDto = z.infer<
  typeof getMessageAttachmentUrlSchema
>;
