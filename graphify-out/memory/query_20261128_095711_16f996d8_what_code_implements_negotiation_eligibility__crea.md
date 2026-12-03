---
type: "query"
date: "2026-11-28T09:57:11.463971+00:00"
question: "What code implements negotiation eligibility, creation, response, action-request continuation, execution submission rejection/revision exhaustion, and the frontend negotiation UI?"
contributor: "graphify"
outcome: "useful"
source_nodes: ["Negotiation eligibility and maximum negotiation count", "MilestoneResolutionPanel()", "MilestoneDeliveryPanel()", "Negotiation acceptance creating a continuation ActionRequest transactionally", "submissionworkflow.ts"]
---

# Q: What code implements negotiation eligibility, creation, response, action-request continuation, execution submission rejection/revision exhaustion, and the frontend negotiation UI?

## Answer

Expanded from original query via graph vocab: [negotiation, submissions, submissionworkflow, revisionrequest, rejected, actionrequest, continuation, eligibility, expiry, frontend, panel, milestone]. BFS traversal identified the negotiation domain docs, MilestoneResolutionPanel, MilestoneDeliveryPanel, resolution.service, execution submission workflow/query hooks, and negotiation eligibility/ActionRequest/expiry architecture nodes. The graph does not show an implemented rejection-to-revision-exhaustion write path or wired professional response UI.

## Outcome

- Signal: useful

## Source Nodes

- Negotiation eligibility and maximum negotiation count
- MilestoneResolutionPanel()
- MilestoneDeliveryPanel()
- Negotiation acceptance creating a continuation ActionRequest transactionally
- submissionworkflow.ts