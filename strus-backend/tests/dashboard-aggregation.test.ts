import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { prisma } from "../src/core/database/prisma.js";
import {
  closeRedis,
  connectRedis,
} from "../src/core/cache/redis.js";
import {
  ProjectStatus,
  WorkspaceRole,
  WorkspaceType,
} from "../src/generated/prisma/enums.js";
import { ClientDashboardRepository } from "../src/modules/dashboard/repositories/client-dashboard.repository.js";
import { ClientDashboardService } from "../src/modules/dashboard/services/client-dashboard.service.js";

const integrationEnabled = process.env.STRUS_DB_INTEGRATION === "1";

// Connect Redis once for the whole suite (the service uses it for caching).
if (integrationEnabled) {
  await connectRedis();
}

test.after(async () => {
  if (integrationEnabled) {
    await closeRedis();
    await prisma.$disconnect();
    // Prisma's pg pool can keep the event loop alive after disconnect in
    // some Node versions. Force a clean exit for the test process.
    setTimeout(() => process.exit(0), 100).unref();
  }
});

async function createUser(suffix: string, label: string) {
  return prisma.user.create({
    data: {
      email: `dashboard-${label}-${suffix}@example.com`,
    },
  });
}

async function createWorkspace(
  ownerId: string,
  suffix: string,
  label: string
) {
  return prisma.workspace.create({
    data: {
      ownerId,
      name: `Dashboard ${label} ${suffix}`,
      slug: `dashboard-${label}-${suffix}`.toLowerCase(),
      workspaceType: WorkspaceType.PERSONAL,
      members: {
        create: {
          userId: ownerId,
          role: WorkspaceRole.OWNER,
        },
      },
    },
  });
}

async function createProject(
  workspaceId: string,
  createdById: string,
  status: ProjectStatus,
  suffix: string,
  label: string
) {
  return prisma.project.create({
    data: {
      workspaceId,
      createdById,
      title: `Project ${label} ${suffix}`,
      status,
    },
  });
}

test(
  "dashboard aggregation matches JS counting behavior",
  { skip: !integrationEnabled },
  async (t) => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);

    const user = await createUser(suffix, "owner");
    const otherUser = await createUser(suffix, "other");

    const workspaceA = await createWorkspace(
      user.id,
      suffix,
      "a"
    );
    const workspaceB = await createWorkspace(
      user.id,
      suffix,
      "b"
    );
    const otherWorkspace = await createWorkspace(
      otherUser.id,
      suffix,
      "other"
    );

    // Workspace A: 2 ACTIVE, 1 DRAFT, 1 COMPLETED
    await createProject(
      workspaceA.id,
      user.id,
      ProjectStatus.ACTIVE,
      suffix,
      "a1"
    );
    await createProject(
      workspaceA.id,
      user.id,
      ProjectStatus.ACTIVE,
      suffix,
      "a2"
    );
    await createProject(
      workspaceA.id,
      user.id,
      ProjectStatus.DRAFT,
      suffix,
      "a3"
    );
    await createProject(
      workspaceA.id,
      user.id,
      ProjectStatus.COMPLETED,
      suffix,
      "a4"
    );

    // Workspace B: 1 ACTIVE, 2 DRAFT
    await createProject(
      workspaceB.id,
      user.id,
      ProjectStatus.ACTIVE,
      suffix,
      "b1"
    );
    await createProject(
      workspaceB.id,
      user.id,
      ProjectStatus.DRAFT,
      suffix,
      "b2"
    );
    await createProject(
      workspaceB.id,
      user.id,
      ProjectStatus.DRAFT,
      suffix,
      "b3"
    );

    // Other user's workspace: 5 ACTIVE (must be excluded)
    for (let i = 0; i < 5; i++) {
      await createProject(
        otherWorkspace.id,
        otherUser.id,
        ProjectStatus.ACTIVE,
        suffix,
        `o${i}`
      );
    }

    await t.test("overview counts are correct and scoped", async () => {
      const overview =
        await ClientDashboardService.getOverview(user.id);

      assert.equal(overview.totalWorkspaces, 2);
      assert.equal(overview.totalProjects, 7);
      assert.equal(overview.activeProjects, 3);
      assert.equal(overview.draftProjects, 3);
      assert.equal(overview.completedProjects, 1);
    });

    await t.test("workspace summaries are correct and scoped", async () => {
      const summaries =
        await ClientDashboardService.getWorkspaces(user.id);

      assert.equal(summaries.length, 2);

      const a = summaries.find((s) => s.id === workspaceA.id);
      const b = summaries.find((s) => s.id === workspaceB.id);

      assert.ok(a);
      assert.ok(b);

      assert.equal(a!.totalProjects, 4);
      assert.equal(a!.activeProjects, 2);
      assert.equal(a!.draftProjects, 1);
      assert.equal(a!.completedProjects, 1);

      assert.equal(b!.totalProjects, 3);
      assert.equal(b!.activeProjects, 1);
      assert.equal(b!.draftProjects, 2);
      assert.equal(b!.completedProjects, 0);
    });

    await t.test("unauthorized workspace is excluded", async () => {
      const summaries =
        await ClientDashboardService.getWorkspaces(user.id);

      assert.ok(
        !summaries.some((s) => s.id === otherWorkspace.id),
        "Other user's workspace must not appear"
      );
    });

    await t.test("zero-count statuses are zero, not missing", async () => {
      const summaries =
        await ClientDashboardService.getWorkspaces(user.id);

      const b = summaries.find((s) => s.id === workspaceB.id);
      assert.ok(b);
      assert.equal(b!.completedProjects, 0);
    });

    // Cleanup
    await prisma.project.deleteMany({
      where: {
        workspaceId: {
          in: [workspaceA.id, workspaceB.id, otherWorkspace.id],
        },
      },
    });
    await prisma.workspaceMember.deleteMany({
      where: {
        workspaceId: {
          in: [workspaceA.id, workspaceB.id, otherWorkspace.id],
        },
      },
    });
    await prisma.workspace.deleteMany({
      where: {
        id: {
          in: [workspaceA.id, workspaceB.id, otherWorkspace.id],
        },
      },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [user.id, otherUser.id] } },
    });
  }
);

test(
  "dashboard aggregation handles no projects",
  { skip: !integrationEnabled },
  async () => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);

    const user = await createUser(suffix, "empty");
    const workspace = await createWorkspace(
      user.id,
      suffix,
      "empty"
    );

    const overview =
      await ClientDashboardService.getOverview(user.id);

    assert.equal(overview.totalWorkspaces, 1);
    assert.equal(overview.totalProjects, 0);
    assert.equal(overview.activeProjects, 0);
    assert.equal(overview.draftProjects, 0);
    assert.equal(overview.completedProjects, 0);

    const summaries =
      await ClientDashboardService.getWorkspaces(user.id);

    assert.equal(summaries.length, 1);
    assert.equal(summaries[0]!.totalProjects, 0);
    assert.equal(summaries[0]!.activeProjects, 0);
    assert.equal(summaries[0]!.draftProjects, 0);
    assert.equal(summaries[0]!.completedProjects, 0);

    // Cleanup
    await prisma.workspaceMember.deleteMany({
      where: { workspaceId: workspace.id },
    });
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
);

test(
  "dashboard aggregation handles a single project",
  { skip: !integrationEnabled },
  async () => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);

    const user = await createUser(suffix, "single");
    const workspace = await createWorkspace(
      user.id,
      suffix,
      "single"
    );

    await createProject(
      workspace.id,
      user.id,
      ProjectStatus.ACTIVE,
      suffix,
      "single"
    );

    const overview =
      await ClientDashboardService.getOverview(user.id);

    assert.equal(overview.totalProjects, 1);
    assert.equal(overview.activeProjects, 1);
    assert.equal(overview.draftProjects, 0);
    assert.equal(overview.completedProjects, 0);

    // Cleanup
    await prisma.project.deleteMany({
      where: { workspaceId: workspace.id },
    });
    await prisma.workspaceMember.deleteMany({
      where: { workspaceId: workspace.id },
    });
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
);

test(
  "dashboard aggregation handles a large project count",
  { skip: !integrationEnabled },
  async () => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);

    const user = await createUser(suffix, "large");
    const workspace = await createWorkspace(
      user.id,
      suffix,
      "large"
    );

    const statuses = [
      ProjectStatus.ACTIVE,
      ProjectStatus.DRAFT,
      ProjectStatus.COMPLETED,
    ];

    const projects = Array.from({ length: 150 }, (_, i) => ({
      workspaceId: workspace.id,
      createdById: user.id,
      title: `Large ${i} ${suffix}`,
      status: statuses[i % statuses.length]!,
    }));

    await prisma.project.createMany({ data: projects });

    const overview =
      await ClientDashboardService.getOverview(user.id);

    assert.equal(overview.totalProjects, 150);
    assert.equal(overview.activeProjects, 50);
    assert.equal(overview.draftProjects, 50);
    assert.equal(overview.completedProjects, 50);

    // Cleanup
    await prisma.project.deleteMany({
      where: { workspaceId: workspace.id },
    });
    await prisma.workspaceMember.deleteMany({
      where: { workspaceId: workspace.id },
    });
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
);

test(
  "repository status aggregation returns per-workspace tuples",
  { skip: !integrationEnabled },
  async () => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);

    const user = await createUser(suffix, "repo");
    const workspace = await createWorkspace(
      user.id,
      suffix,
      "repo"
    );

    await createProject(
      workspace.id,
      user.id,
      ProjectStatus.ACTIVE,
      suffix,
      "r1"
    );
    await createProject(
      workspace.id,
      user.id,
      ProjectStatus.ACTIVE,
      suffix,
      "r2"
    );

    const rows =
      await ClientDashboardRepository.getProjectStatusCountsByWorkspace(
        user.id
      );

    const activeRow = rows.find(
      (r) =>
        r.workspaceId === workspace.id &&
        r.status === ProjectStatus.ACTIVE
    );

    assert.ok(activeRow);
    assert.equal(Number(activeRow!.count), 2);

    // Cleanup
    await prisma.project.deleteMany({
      where: { workspaceId: workspace.id },
    });
    await prisma.workspaceMember.deleteMany({
      where: { workspaceId: workspace.id },
    });
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
);
