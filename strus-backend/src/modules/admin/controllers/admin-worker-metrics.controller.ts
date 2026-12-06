import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { getWorkerMetrics } from "../../../core/queues/worker-metrics.js";

/**
 * Authenticated operational metrics for the event worker.
 *
 * Exposes only aggregate counts and timestamps. No user IDs, secrets, or
 * message content are included. Access is restricted to platform
 * administrators by the route middleware.
 */
export class AdminWorkerMetricsController {
  static async get(
    _req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const metrics = await getWorkerMetrics();

      res.status(200).json({
        success: true,
        data: metrics,
      });
    } catch (error) {
      next(error);
    }
  }
}
