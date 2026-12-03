import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { isNegotiationParty } from "../src/modules/negotiation/utils/negotiation-party.js";

test("only the project client or assigned professional is a negotiation party", () => {
  const client = "3032d22f-0a80-4af8-850b-916e396e5ffd";
  const professional = "4509abe7-3ad5-4eb6-a08f-ad6a07970156";
  const outsider = "11111111-1111-4111-8111-111111111111";

  const context = {
    projectCreatedById: client,
    assignedProfessionalId: professional,
  };

  assert.equal(isNegotiationParty(client, context), true);
  assert.equal(isNegotiationParty(professional, context), true);
  assert.equal(isNegotiationParty(outsider, context), false);
});

test("negotiation reads enforce the party rule before cache access", () => {
  const source = readFileSync(
    new URL(
      "../src/modules/negotiation/controllers/negotiation.controller.ts",
      import.meta.url
    ),
    "utf8"
  );

  assert.ok(source.includes("isNegotiationParty"));
  assert.ok(source.includes("findMilestoneForPartyCheck"));
  assert.equal(
    source.match(/isNegotiationParty\(/g)?.length ?? 0,
    2
  );

  const partyIndex = source.indexOf(
    "!isNegotiationParty("
  );
  const cacheIndex = source.indexOf(
    "NegotiationCache.get"
  );

  assert.ok(partyIndex >= 0);
  assert.ok(cacheIndex >= 0);
  assert.ok(partyIndex < cacheIndex);
});
