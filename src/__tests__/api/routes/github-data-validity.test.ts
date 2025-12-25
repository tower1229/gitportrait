/**
 * Data Validity Logic Tests
 *
 * Unit tests for data validity check logic (PRD: data-refresh-and-validation-enhancement).
 * Tests the data integrity validation logic in isolation.
 *
 * Note: This tests the validity logic as a pure function, not the full API route.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// Test the validity logic as a pure function
async function checkDataValidity(
  checkBasicData: () => Promise<{ valid?: boolean; issues?: string[] }>,
  checkExtendedData: () => Promise<{ valid?: boolean; issues?: string[] }>
): Promise<{
  success: boolean;
  data: {
    basicData: { valid: boolean; issues?: string[] };
    extendedData: { valid: boolean; issues?: string[] };
    isComplete: boolean;
    requiresRetry: boolean;
  };
}> {
  const basicDataStatus = await checkBasicData();
  const extendedDataStatus = await checkExtendedData();

  const basicDataValid = basicDataStatus.valid ?? false;
  const extendedDataValid = extendedDataStatus.valid ?? false;
  const isComplete = basicDataValid && extendedDataValid;
  const requiresRetry = !isComplete;

  return {
    success: true,
    data: {
      basicData: {
        valid: basicDataValid,
        issues: basicDataStatus.issues,
      },
      extendedData: {
        valid: extendedDataValid,
        issues: extendedDataStatus.issues,
      },
      isComplete,
      requiresRetry,
    },
  };
}

describe("Data Validity Logic", () => {
  let mockCheckBasicData: ReturnType<typeof vi.fn>;
  let mockCheckExtendedData: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockCheckBasicData = vi.fn();
    mockCheckExtendedData = vi.fn();
  });

  describe("B23: Both data complete", () => {
    it("should return isComplete: true and requiresRetry: false when both data are valid", async () => {
      // Arrange
      mockCheckBasicData.mockResolvedValue({
        valid: true,
        issues: undefined,
      });
      mockCheckExtendedData.mockResolvedValue({
        valid: true,
        issues: undefined,
      });

      // Act
      const result = await checkDataValidity(mockCheckBasicData, mockCheckExtendedData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data.isComplete).toBe(true);
      expect(result.data.requiresRetry).toBe(false);
      expect(result.data.basicData.valid).toBe(true);
      expect(result.data.extendedData.valid).toBe(true);
      expect(result.data.basicData.issues).toBeUndefined();
      expect(result.data.extendedData.issues).toBeUndefined();
    });
  });

  describe("B24: Basic data incomplete", () => {
    it("should return isComplete: false when basicData is invalid", async () => {
      // Arrange
      mockCheckBasicData.mockResolvedValue({
        valid: false,
        issues: ["login 字段为空"],
      });
      mockCheckExtendedData.mockResolvedValue({
        valid: true,
        issues: undefined,
      });

      // Act
      const result = await checkDataValidity(mockCheckBasicData, mockCheckExtendedData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data.isComplete).toBe(false);
      expect(result.data.requiresRetry).toBe(true);
      expect(result.data.basicData.valid).toBe(false);
      expect(result.data.basicData.issues).toEqual(["login 字段为空"]);
      expect(result.data.extendedData.valid).toBe(true);
    });
  });

  describe("B25: Extended data incomplete", () => {
    it("should return isComplete: false when extendedData is invalid", async () => {
      // Arrange
      mockCheckBasicData.mockResolvedValue({
        valid: true,
        issues: undefined,
      });
      mockCheckExtendedData.mockResolvedValue({
        valid: false,
        issues: ["recentRepositoriesData 字段为 null"],
      });

      // Act
      const result = await checkDataValidity(mockCheckBasicData, mockCheckExtendedData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data.isComplete).toBe(false);
      expect(result.data.requiresRetry).toBe(true);
      expect(result.data.basicData.valid).toBe(true);
      expect(result.data.extendedData.valid).toBe(false);
      expect(result.data.extendedData.issues).toEqual(["recentRepositoriesData 字段为 null"]);
    });
  });

  describe("B26: Both data incomplete", () => {
    it("should return isComplete: false when both data are invalid", async () => {
      // Arrange
      mockCheckBasicData.mockResolvedValue({
        valid: false,
        issues: ["commits 字段为 null"],
      });
      mockCheckExtendedData.mockResolvedValue({
        valid: false,
        issues: ["commitsData 字段为 null"],
      });

      // Act
      const result = await checkDataValidity(mockCheckBasicData, mockCheckExtendedData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data.isComplete).toBe(false);
      expect(result.data.requiresRetry).toBe(true);
      expect(result.data.basicData.valid).toBe(false);
      expect(result.data.extendedData.valid).toBe(false);
    });
  });

  describe("B27: Empty issues arrays", () => {
    it("should return undefined issues when data is valid", async () => {
      // Arrange
      mockCheckBasicData.mockResolvedValue({
        valid: true,
        issues: undefined,
      });
      mockCheckExtendedData.mockResolvedValue({
        valid: true,
        issues: undefined,
      });

      // Act
      const result = await checkDataValidity(mockCheckBasicData, mockCheckExtendedData);

      // Assert
      expect(result.data.basicData.issues).toBeUndefined();
      expect(result.data.extendedData.issues).toBeUndefined();
    });
  });

  describe("B28: Multiple issues", () => {
    it("should return all issues when multiple problems exist", async () => {
      // Arrange
      mockCheckBasicData.mockResolvedValue({
        valid: false,
        issues: ["login 字段为空", "commits 字段为 null", "pullRequests 字段为 null"],
      });
      mockCheckExtendedData.mockResolvedValue({
        valid: false,
        issues: ["recentRepositoriesData 字段为 null", "commitsData 字段为 null"],
      });

      // Act
      const result = await checkDataValidity(mockCheckBasicData, mockCheckExtendedData);

      // Assert
      expect(result.data.basicData.issues).toHaveLength(3);
      expect(result.data.extendedData.issues).toHaveLength(2);
    });
  });
});

