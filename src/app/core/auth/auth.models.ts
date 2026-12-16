// The same shapes as the Java records of the drive backend

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  fullName: string;
  avatarUrl: string | null;
  password: string;
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
}

export type UserRole = 'ADMIN' | 'USER' | 'VIEWER';

export interface UserResponse {
  id: number;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  role: UserRole;
  emailVerifiedAt: string | null;
  storageQuotaBytes: number;
  storageUsedBytes: number;
  createdAt: string;
}

// What JwtService puts inside the access token
export interface TokenPayload {
  sub: string; // the user id
  role: UserRole;
  iat: number;
  exp: number;
}
