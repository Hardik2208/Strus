import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import test from "node:test";

import app from "../src/app.js";
import { env } from "../src/core/config/env.js";
import {
  closeRedis,
  connectRedis,
} from "../src/core/cache/redis.js";
import { prisma } from "../src/core/database/prisma.js";
import {
  AgreementInvitationStatus,
  AgreementParticipantRole,
  DevicePlatform,
  MilestoneStatus,
  NegotiationStatus,
  PartyResponseStatus,
  SettlementProposal,
  WorkspaceRole,
  WorkspaceType,
} from "../src/generated/prisma/enums.js";
import { JwtUtil } from "../src/modules/auth/utils/jwt.util.js";

const integrationEnabled =
  process.env.STRUS_SECURITY_INTEGRATION === "1";

interface TestAccount {
  userId: string;
  token: string;
}

async function createAccount(
  suffix: string,
  label: string
): Promise<TestAccount> {
  const user = await prisma.user.create({
    data: {
      email: `sec-neg-${label}-${suffix}@example.com`,
      profile: {
        create: {
          username: `neg_${label}_${suffix}`.slice(0, 30),
          firstName: "Security",
          lastName: label,
          countryCode: "US",
          timezone: "UTC",
        },
      },
    },
  });

  const device = await prisma.device.create({
    data: {
      userId: user.id,
      deviceIdentifier: `neg-device-${label}-${suffix}`,
      deviceName: "Security test",
      platform: DevicePlatform.WEB,
      lastSeenAt: new Date(),
    },
  });

  const session = await prisma.session.create({
    data: {
      userId: user.id,
      deviceId: device.id,
      refreshTokenHash: randomUUID(),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      lastActivityAt: new Date(),
    },
  });

  return {
    userId: user.id,
    token: JwtUtil.signAccessToken({
      userId: user.id,
      sessionId: session.id,
      deviceId: device.id,
    }),
  };
}

test(
  "negotiation details stay private to the client and assigned professional",
  { skip: !integrationEnabled },
  async () => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);

    let server: Server | null = null;
    let client: TestAccount | null = null;
    let assignedProfessional: TestAccount | null = null;
    let otherProfessional: TestAccount | null = null;
    let workspaceId: string | null = null;
    let projectId: string | null = null;
    let agreementId: string | null = null;

    try {
      await connectRedis();

      client = await createAccount(suffix, "client");
      assignedProfessional = await createAccount(
        suffix,
        "assigned"
      );
      otherProfessional = await createAccount(
        suffix,
        "other"
      );

      const workspace = await prisma.workspace.create({
        data: {
          ownerId: client.userId,
          name: `Security negotiation workspace ${suffix}`,
          slug: `security-negotiation-${suffix}`,
          workspaceType: WorkspaceType.PERSONAL,
          members: {
            create: {
              userId: client.userId,
              role: WorkspaceRole.OWNER,
            },
          },
        },
      });
      workspaceId = workspace.id;

      const project = await prisma.project.create({
        data: {
          workspaceId: workspace.id,
          createdById: client.userId,
          title: `Security negotiation project ${suffix}`,
        },
      });
      projectId = project.id;

      const agreement = await prisma.agreement.create({
        data: {
          projectId: project.id,
          title: "Security test agreement",
          budget: "1000.00",
          expectedDuration: 30,
          createdById: client.userId,
          lastUpdatedById: client.userId,
        },
      });
      agreementId = agreement.id;

      const now = new Date();

      const clientParticipant =
        await prisma.agreementParticipant.create({
          data: {
            agreementId: agreement.id,
            userId: client.userId,
            role: AgreementParticipantRole.CLIENT,
            invitationStatus:
              AgreementInvitationStatus.ACCEPTED,
            respondedAt: now,
            joinedAt: now,
          },
        });

      const assignedParticipant =
        await prisma.agreementParticipant.create({
          data: {
            agreementId: agreement.id,
            userId: assignedProfessional.userId,
            role: AgreementParticipantRole.PROFESSIONAL,
            invitationStatus:
              AgreementInvitationStatus.ACCEPTED,
            respondedAt: now,
            joinedAt: now,
          },
        });

      const otherParticipant =
        await prisma.agreementParticipant.create({
          data: {
            agreementId: agreement.id,
            userId: otherProfessional.userId,
            role: AgreementParticipantRole.PROFESSIONAL,
            invitationStatus:
              AgreementInvitationStatus.ACCEPTED,
            respondedAt: now,
            joinedAt: now,
          },
        });

      assert.ok(clientParticipant);
      assert.ok(otherParticipant);

      const assignedMilestone =
        await prisma.milestone.create({
          data: {
            projectId: project.id,
            agreementParticipantId:
              assignedParticipant.id,
            order: 1,
            allocatedDays: 7,
            paymentAllocation: "500.00",
            status: MilestoneStatus.NEGOTIATION,
            createdById: client.userId,
            updatedById: client.userId,
          },
        });

      await prisma.milestone.create({
        data: {
          projectId: project.id,
          agreementParticipantId: otherParticipant.id,
          order: 2,
          allocatedDays: 7,
          paymentAllocation: "500.00",
          status: MilestoneStatus.NOT_STARTED,
          createdById: client.userId,
          updatedById: client.userId,
        },
      });

      const negotiation =
        await prisma.negotiation.create({
          data: {
            projectId: project.id,
            milestoneId: assignedMilestone.id,
            negotiationNumber: 1,
            initiatedById: client.userId,
            proposedSettlement:
              SettlementProposal.PARTIAL_PAYMENT,
            proposedPercentage: 50,
            reason: "Security IDOR regression",
            status: NegotiationStatus.PENDING,
            waitingStatus:
              PartyResponseStatus.WAITING_FOR_BOTH,
            responseDeadline: new Date(
              Date.now() + 24 * 60 * 60 * 1000
            ),
          },
        });

      server = app.listen(0);
      await once(server, "listening");

      const address = server.address();
      assert.ok(address && typeof address !== "string");

      const base =
        `http://127.0.0.1:${address.port}${env.API_PREFIX}`;

      const request = async (
        path: string,
        token?: string,
        headers?: Record<string, string>
      ) => {
        const response = await fetch(`${base}${path}`, {
          headers: {
            ...(token
              ? { Authorization: `Bearer ${token}` }
              : {}),
            ...headers,
          },
        });

        return {
          status: response.status,
          body: await response.json(),
        };
      };

      const detailPath =
        `/negotiation/${negotiation.id}`;
      const listPath =
        `/negotiation/milestones/${assignedMilestone.id}/negotiations`;

      for (const path of [detailPath, listPath]) {
        // Positive cases: both real parties can read the negotiation.
        const clientRead = await request(
          path,
          client.token
        );
        assert.equal(clientRead.status, 200);

        const professionalRead = await request(
          path,
          assignedProfessional.token
        );
        assert.equal(professionalRead.status, 200);

        // Negative case: an accepted professional assigned to another
        // milestone still passes project access but is not a party here.
        const outsiderRead = await request(
          path,
          otherProfessional.token
        );
        assert.equal(outsiderRead.status, 404);
        assert.equal(
          JSON.stringify(outsiderRead.body).includes(
            negotiation.id
          ),
          false
        );

        // Tampering case: a spoofed identity header cannot widen scope.
        const spoofedRead = await request(
          path,
          otherProfessional.token,
          { "x-user-id": client.userId }
        );
        assert.equal(spoofedRead.status, 404);
      }
    } finally {
      if (server) {
        await new Promise<void>((resolve) =>
          server!.close(() => resolve())
        );
      }

      await prisma.negotiation.deleteMany({
        where: { projectId: projectId ?? "" },
      });
      await prisma.milestone.deleteMany({
        where: { projectId: projectId ?? "" },
      });
      if (agreementId) {
        await prisma.agreementParticipant.deleteMany({
          where: { agreementId },
        });
      }
      await prisma.agreement.deleteMany({
        where: { projectId: projectId ?? "" },
      });
      await prisma.project.deleteMany({
        where: { id: projectId ?? "" },
      });
      if (workspaceId) {
        await prisma.workspace.deleteMany({
          where: { id: workspaceId },
        });
      }

      const accountIds = [
        client?.userId ?? "",
        assignedProfessional?.userId ?? "",
        otherProfessional?.userId ?? "",
      ].filter(Boolean);

      await prisma.session.deleteMany({
        where: { userId: { in: accountIds } },
      });
      await prisma.device.deleteMany({
        where: { userId: { in: accountIds } },
      });
      await prisma.userProfile.deleteMany({
        where: { userId: { in: accountIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: accountIds } },
      });

      await closeRedis();
      await prisma.$disconnect();
    }
  }
);
