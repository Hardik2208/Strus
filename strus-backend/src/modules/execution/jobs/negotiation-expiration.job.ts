import { prisma } from "../../../core/database/prisma.js";

import { logger } from "../../../core/logger/index.js";

import { NegotiationRepository } from "../../negotiation/repositories/negotiation.repository.js";
import { NegotiationService } from "../../negotiation/services/negotiation.service.js";

import { NegotiationPublisher } from "../../event/publishers/negotiation.publisher.js";
import { NegotiationCache } from "../../negotiation/cache/negotiation.cache.js";
import { NegotiationSocket } from "../../../core/socket/negotiation.socket.js";

export class NegotiationExpiryJob {

  // ==================================================
  // Execute
  // ==================================================

  static async execute(): Promise<void> {

    const batchSize = 100;
    const maxBatches = 100;
    let cursor: string | undefined;
    let processed = 0;

    for (
      let batch = 0;
      batch < maxBatches;
      batch += 1
    ) {

      const negotiations =
        await NegotiationRepository.findExpiredNegotiations(
          batchSize,
          cursor
        );

      if (
        negotiations.length === 0
      ) {
        break;
      }

      logger.info(
      {
        count:
          negotiations.length,
      },
      "Running negotiation expiry job."
    );

    for (
      const negotiation
      of negotiations
    ) {

      try {

        // ==========================================
        // Expire Negotiation
        // ==========================================

        const result =
          await prisma.$transaction(
            async (tx) => {

              return NegotiationService.expireNegotiation(
                tx,
                negotiation.id
              );

            }
          );

        // ==========================================
        // Already processed / not yet expired
        // ==========================================

        if (!result) {
          continue;
        }

        // ==========================================
        // Publish Event AFTER Transaction Commit
        // ==========================================

        await NegotiationPublisher
          .publishNegotiationExpired({

            negotiationId:
              result.id,

            projectId:
              result.projectId,

            createdById:
              negotiation.initiatedById,

          });

        await Promise.all([

          NegotiationCache.invalidateNegotiation(
            result.id
          ),

          NegotiationCache.invalidateMilestone(
            result.milestoneId
          ),

        ]);

        const recipientIds = [
          ...new Set([
            negotiation.project.createdById,
            negotiation.milestone.agreementParticipant.userId,
          ]),
        ];

        for (const recipientId of recipientIds) {
          NegotiationSocket.emitNegotiationExpired(
            recipientId,
            {
              negotiationId:
                result.id,

              projectId:
                result.projectId,

              milestoneId:
                result.milestoneId,

            }
          );
        }

        logger.info(
          {
            negotiationId:
              result.id,

            projectId:
              result.projectId,
          },
          "Negotiation expired and event published."
        );

      } catch (error) {

        // ==========================================
        // Isolate Failure
        // ==========================================

        logger.error(
          {
            error,

            negotiationId:
              negotiation.id,

            projectId:
              negotiation.projectId,
          },
          "Failed to expire negotiation."
        );

      }

    }

      processed +=
        negotiations.length;

      const lastNegotiation =
        negotiations.at(-1);

      if (!lastNegotiation) {
        break;
      }

      cursor = lastNegotiation.id;

    }

    logger.info(
      {
        processed,
      },
      "Negotiation expiry job completed."
    );

  }

}