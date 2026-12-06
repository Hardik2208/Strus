import { apiClient } from '../../../lib/api/api-client';
import type { ApiSuccess } from '../../../lib/api/api-error';

import type { AvatarResponse } from '../types/user.types';

export interface AvatarDeleteResponse {
  success: boolean;
  message: string;
}

export interface AvatarAccessUrlResponse {
  avatarUrl: string | null;
}

export const avatarService = {
  async uploadAvatar(file: File): Promise<ApiSuccess<AvatarResponse>> {
    const formData = new FormData();

    // Must match uploadAvatar.single("avatar") in the backend.
    formData.append('avatar', file, file.name);

    return apiClient.post<any, ApiSuccess<AvatarResponse>>(
      '/users/me/avatar',
      formData
    );
  },

  async deleteAvatar(): Promise<AvatarDeleteResponse> {
    return apiClient.delete<any, AvatarDeleteResponse>(
      '/users/me/avatar'
    );
  },

  async getAvatarAccessUrl(): Promise<ApiSuccess<AvatarAccessUrlResponse>> {
    return apiClient.get<any, ApiSuccess<AvatarAccessUrlResponse>>(
      '/users/me/avatar/access-url'
    );
  },

  async getAvatarAccessUrlForUser(
    userId: string
  ): Promise<ApiSuccess<AvatarAccessUrlResponse>> {
    return apiClient.get<any, ApiSuccess<AvatarAccessUrlResponse>>(
      `/users/${userId}/avatar/access-url`
    );
  },
};