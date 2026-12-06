import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { AvatarService } from "../services/avatar.service.js";

export class AvatarController {
  // ==================================================
  // Upload Avatar
  // ==================================================

  static async upload(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const response =
        await AvatarService.upload(
          req.user.id,
          req.file
        );

      res.status(200).json({
        success: true,
        message:
          "Avatar uploaded successfully.",
        data: response,
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Delete Avatar
  // ==================================================

  static async remove(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      await AvatarService.remove(
        req.user.id
      );

      res.status(200).json({
        success: true,
        message:
          "Avatar removed successfully.",
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Get Avatar Access URL (short-lived signed URL)
  // ==================================================

  static async getAccessUrl(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const response =
        await AvatarService.getAccessUrl(
          req.user.id
        );

      res.status(200).json({
        success: true,
        data: response,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getAccessUrlForUser(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { userId } = req.params as { userId: string };

      // Users cannot fetch their own avatar through this endpoint; use /me
      if (userId === req.user.id) {
        res.status(200).json({
          success: true,
          data: { avatarUrl: null },
        });
        return;
      }

      const response =
        await AvatarService.getAccessUrlForUser(
          req.user.id,
          userId
        );

      res.status(200).json({
        success: true,
        data: response,
      });
    } catch (error) {
      next(error);
    }
  }
}