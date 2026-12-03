import { addEventJob } from "../utils/add-event-job.js";
import type { JobsOptions } from "bullmq";


import type {
  NotificationJob,
  DisputeCreatedJobData,
  DisputeResolutionProposedJobData,
  DisputeResolvedJobData,
  DisputeClosedJobData,
} from "../types/notification.types.js";

import {
  NotificationJobType,
} from "../types/notification.types.js";

export class DisputePublisher {

  /**
   * Publish Dispute Created notification.
   */
  static async publishDisputeCreated(
    payload: DisputeCreatedJobData,
    options?: JobsOptions
  ): Promise<void> {

    const job: NotificationJob = {
      type: NotificationJobType.DISPUTE_CREATED,
      payload,
    };

    await addEventJob(job, options);

  }

  /**
   * Publish Resolution Proposed notification.
   */
  static async publishResolutionProposed(
    payload: DisputeResolutionProposedJobData,
    options?: JobsOptions
  ): Promise<void> {

    const job: NotificationJob = {
      type: NotificationJobType.DISPUTE_RESOLUTION_PROPOSED,
      payload,
    };

    await addEventJob(job, options);

  }

  /**
   * Publish Dispute Resolved notification.
   */
  static async publishDisputeResolved(
    payload: DisputeResolvedJobData,
    options?: JobsOptions
  ): Promise<void> {

    const job: NotificationJob = {
      type: NotificationJobType.DISPUTE_RESOLVED,
      payload,
    };

    await addEventJob(job, options);

  }

  /**
   * Publish Dispute Closed notification.
   */
  static async publishDisputeClosed(
    payload: DisputeClosedJobData,
    options?: JobsOptions
  ): Promise<void> {

    const job: NotificationJob = {
      type: NotificationJobType.DISPUTE_CLOSED,
      payload,
    };

    await addEventJob(job, options);

  }

}