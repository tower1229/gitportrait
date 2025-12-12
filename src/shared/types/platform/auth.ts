/**
 * NextAuth.js 认证相关类型定义
 *
 * 这些类型扩展了 NextAuth 的默认类型，添加了应用特定的用户属性
 */

import type { DefaultSession } from "next-auth";
import type { JWT } from "next-auth/jwt";

// 扩展 NextAuth 的 User 类型
export interface AppUser {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
  username: string;
  githubId: string;
  avatarUrl: string;
  createdAt?: Date;
}

// 扩展 NextAuth 的 Session 类型
export interface AppSession extends DefaultSession {
  user: AppUser;
}

// 扩展 NextAuth 的 JWT 类型
export interface AppJWT {
  sub?: string;
  name?: string;
  email?: string;
  picture?: string;
  username: string;
  githubId: string;
  avatarUrl: string;
  createdAt?: Date;
  userId?: string;
}

// NextAuth 模块扩展
declare module "next-auth" {
  interface User extends AppUser {}
  interface Session extends AppSession {}
}

declare module "next-auth/jwt" {
  interface JWT extends AppJWT {}
}
