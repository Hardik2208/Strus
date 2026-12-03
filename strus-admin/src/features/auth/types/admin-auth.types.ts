import type { PlatformAdminMe } from "../../admin/types/platform-admin.types";

export interface AuthenticatedUser {
  id: string;
  sessionId: string;
  deviceId: string;
  email: string;
  profileCompleted: boolean;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  profileCompleted: boolean;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface DeviceInformation {
  deviceIdentifier: string;
  deviceName: string;
  platform: string;
  browser: string;
  operatingSystem: string;
}

export interface AuthenticatedAdmin {
  user: AuthenticatedUser;
  admin: PlatformAdminMe;
}
