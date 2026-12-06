import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { prisma } from "../src/core/database/prisma.js";
import {
  ConversationStatus,
  ConversationType,
  MessageAttachmentType,
  MessageStatus,
  MessageType,
  WorkspaceRole,
  WorkspaceType,
} from "../src/generated/prisma/enums.js";
import { MessageRepository } from "../src/modules/communication/repositories/message.repository.js";

const integrationEnabled = process.env.STRUS_DB_INTEGRATION === "1";

test.after(async () => {
  if (integrationEnabled) {
    await prisma.$disconnect();
    setTimeout(() => process.exit(0), 100).unref();
  }
});

async function createUser(suffix: string, label: string) {
  return prisma.user.create({
    data: {
      email: `attachment-sec-${label}-${suffix}@example.com`,
    },
  });
}

test(
  "message attachment delivery is authorized by conversation participation",
  { skip: !integrationEnabled },
  async (t) => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);

    const participant = await createUser(suffix, "participant");
    const outsider = await createUser(suffix, "outsider");

    const workspace = await prisma.workspace.create({
      data: {
        ownerId: participant.id,
        name: `Attachment sec ${suffix}`,
        slug: `attachment-sec-${suffix}`.toLowerCase(),
        workspaceType: WorkspaceType.PERSONAL,
        members: {
          create: {
            userId: participant.id,
            role: WorkspaceRole.OWNER,
          },
        },
      },
    });

    const conversation = await prisma.conversation.create({
      data: {
        type: ConversationType.WORKSPACE,
        status: ConversationStatus.ACTIVE,
        workspaceId: workspace.id,
        participants: {
          create: {
            userId: participant.id,
          },
        },
      },
    });

    const message = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderId: participant.id,
        sequence: 1,
        type: MessageType.USER,
        status: MessageStatus.ACTIVE,
        content: "hello",
      },
    });

    const attachment = await prisma.messageAttachment.create({
      data: {
        messageId: message.id,
        publicId: `strus/workspace-chat/${suffix}`,
        url: "",
        originalName: "file.pdf",
        mimeType: "application/pdf",
        extension: ".pdf",
        attachmentType: MessageAttachmentType.DOCUMENT,
        size: BigInt(1024),
      },
    });

    await t.test("participant can resolve the attachment", async () => {
      const found =
        await MessageRepository.findAttachmentForDelivery(
          message.id,
          attachment.id,
          participant.id
        );

      assert.ok(found);
      assert.equal(found!.id, attachment.id);
    });

    await t.test("non-participant cannot resolve the attachment", async () => {
      const found =
        await MessageRepository.findAttachmentForDelivery(
          message.id,
          attachment.id,
          outsider.id
        );

      assert.equal(found, null);
    });

    await t.test("deleted message hides the attachment", async () => {
      await prisma.message.update({
        where: { id: message.id },
        data: { deletedAt: new Date() },
      });

      const found =
        await MessageRepository.findAttachmentForDelivery(
          message.id,
          attachment.id,
          participant.id
        );

      assert.equal(found, null);
    });

    // Cleanup
    await prisma.messageAttachment.deleteMany({
      where: { messageId: message.id },
    });
    await prisma.message.deleteMany({
      where: { conversationId: conversation.id },
    });
    await prisma.conversationParticipant.deleteMany({
      where: { conversationId: conversation.id },
    });
    await prisma.conversation.delete({
      where: { id: conversation.id },
    });
    await prisma.workspaceMember.deleteMany({
      where: { workspaceId: workspace.id },
    });
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.deleteMany({
      where: { id: { in: [participant.id, outsider.id] } },
    });
  }
);
