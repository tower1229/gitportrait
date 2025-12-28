# Database Schema Audit Report

Date: 2025-12-28

## Overview

A comprehensive audit of the database schema defined in `src/services/db/schema.ts` and related type definitions. The goal is to identify redundant tables, fields, and inconsistencies between the database schema and application types.

## Findings by Table

### 1. `ai_portraits`

**Status**: Critical Inconsistency Found

- **Schema Definition (`schema.ts`)**:
  - The following fields are **NOT** present in the Drizzle schema definition (which implies they are treated as removed by the ORM):
    - `imageStatus` (Note: `status` exists)
    - `why`
    - `whyZh`
    - `taglineZh`
    - `imagePrompt`
    - `promptVersion`
- **Type Definition (`src/shared/types/ai/portrait.ts`)**:
  - The `PortraitData` interface **STILL CONTAINS** these fields:
    - `taglineZh?: string | null`
    - `why?: string | null`
    - `whyZh?: string | null`
    - `imagePrompt: string`
    - `promptVersion: string`
- **Redundancy Diagnosis**:
  - The mismatch between `schema.ts` and TypeScript types is a significant issue. The application code believes these fields exist and may try to use them, while `drizzle-orm` queries likely exclude them (or they are not mapped).
  - `status` in schema seems to cover the role of `imageStatus`.
  - **Action Required**: Remove these fields from TypeScript definitions (`src/shared/types/ai/portrait.ts`) and ensure all client code references are updated or removed.

### 2. `user_quotas`

**Status**: Legacy Field Identified

- **Field**: `imageGenUsed`
- **Usage**: Marked as "Legacy field (kept for compatibility, use imageGenLifetimeUsed instead)".
- **Redundancy Diagnosis**:
  - This field is redundant as `imageGenLifetimeUsed` and `imageGenMonthlyUsed` have superseded it.
  - **Action Required**: Plan for deprecated field removal after verifying all application logic has migrated to the new quota fields.

### 3. `ai_analyses`

**Status**: Potential Redundancy

- **Field**: `finalText` vs `writerText`
- **Observation**: Schema comment states `finalText: // Final text (same as writer_text, no Critic stage)`.
- **Redundancy Diagnosis**:
  - If `finalText` is always identical to `writerText` (due to the removal of a Critic stage or pipeline simplification), storing both is redundant.
  - **Action Required**: Verify if `finalText` ever differs. If not, consider removing one.

### 4. `users`

**Status**: Potential Redundancy / Confusion

- **Field**: `displayName` vs `name`
- **Observation**:
  - `name`: Standard field (Better Auth compat).
  - `displayName`: Custom field.
- **Redundancy Diagnosis**:
  - If `displayName` is intended to be the user's display name, and `name` is also used for the same purpose (or synced from OAuth provider), having both can lead to UI inconsistencies if they get out of sync.
  - **Action Required**: Review usage.

## Conclusion

The investigation confirms several redundancies. The most immediate priority is the `ai_portraits` cleanup which is already planned in the PRD. The `user_quotas` legacy field is a secondary target.
