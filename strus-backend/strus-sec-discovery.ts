import { prisma } from "/app/src/core/database/prisma.js";

async function main() {
  const users = await prisma.user.findMany({
    where: { status: "ACTIVE", deletedAt: null },
    select: {
      id: true,
      sessions: {
        where: {
          status: "ACTIVE",
          expiresAt: { gt: new Date() },
        },
        orderBy: { lastActivityAt: "desc" },
        take: 1,
        select: { id: true, deviceId: true },
      },
      workspaceMemberships: {
        select: {
          workspaceId: true,
          role: true,
          workspace: {
            select: {
              name: true,
              projects: {
                select: { id: true },
                take: 2,
              },
            },
          },
        },
      },
    },
    take: 25,
  });

  for (const user of users) {
    if (!user.sessions.length) continue;
    console.log(
      JSON.stringify({
        userId: user.id,
        sessionId: user.sessions[0]!.id,
        deviceId: user.sessions[0]!.deviceId,
        memberships: user.workspaceMemberships.map((m) => ({
          workspaceId: m.workspaceId,
          role: m.role,
          projectIds: m.workspace.projects.map((p) => p.id),
        })),
      })
    );
  }

  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(
    "DISCOVERY_ERROR",
    error instanceof Error ? error.message : error
  );
  process.exit(1);
});
