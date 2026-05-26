/**
 * GitHub Data Retry Logic Tests
 *
 * Unit tests for data retry logic (PRD: data-refresh-and-validation-enhancement).
 * Tests the free retry mechanism that does not consume quota.
 *
 * Note: This tests the retry logic in isolation, not the full API route.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// Test the retry logic as a pure function
async function retryDataLogic(
  checkBasicData: () => Promise<{ valid: boolean; issues?: string[] }>,
  checkExtendedData: () => Promise<{ valid: boolean; issues?: string[] }>,
  fixBasicData: () => Promise<{ success: boolean }>,
  fixExtendedData: () => Promise<void>,
  options?: { fixBasicData?: boolean; fixExtendedData?: boolean }
): Promise<{
  success: boolean;
  error?: string;
  basicDataFixed: boolean;
  extendedDataFixed: boolean;
  beforeFix: { basicDataValid: boolean; extendedDataValid: boolean };
  afterFix?: { basicDataValid: boolean; extendedDataValid: boolean };
}> {
  // Check data status
  const basicDataStatus = await checkBasicData();
  const extendedDataStatus = await checkExtendedData();

  const beforeFix = {
    basicDataValid: basicDataStatus.valid,
    extendedDataValid: extendedDataStatus.valid,
  };

  // Reject if data is already complete
  if (beforeFix.basicDataValid && beforeFix.extendedDataValid) {
    return {
      success: false,
      error: "Data is already complete. No retry needed.",
      basicDataFixed: false,
      extendedDataFixed: false,
      beforeFix,
    };
  }

  // Determine what to fix
  // Explicit mode: when either flag is provided, only fix fields explicitly set to true.
  const explicitFixMode =
    options?.fixBasicData !== undefined || options?.fixExtendedData !== undefined;

  const shouldFixBasic =
    (explicitFixMode ? options?.fixBasicData === true : !beforeFix.basicDataValid) &&
    !beforeFix.basicDataValid;

  const shouldFixExtended =
    (explicitFixMode
      ? options?.fixExtendedData === true
      : !beforeFix.extendedDataValid) && !beforeFix.extendedDataValid;

  // Fix data
  let basicDataFixed = false;
  let extendedDataFixed = false;

  if (shouldFixBasic) {
    const result = await fixBasicData();
    if (result.success) {
      basicDataFixed = true;
    }
  }

  if (shouldFixExtended) {
    await fixExtendedData();
    extendedDataFixed = true;
  }

  // Get after fix status
  const afterBasicStatus = basicDataFixed ? await checkBasicData() : basicDataStatus;
  const afterExtendedStatus = extendedDataFixed
    ? await checkExtendedData()
    : extendedDataStatus;

  return {
    success: true,
    basicDataFixed,
    extendedDataFixed,
    beforeFix,
    afterFix: {
      basicDataValid: afterBasicStatus.valid,
      extendedDataValid: afterExtendedStatus.valid,
    },
  };
}

describe("Data Retry Logic", () => {
  let mockCheckBasicData: ReturnType<typeof vi.fn>;
  let mockCheckExtendedData: ReturnType<typeof vi.fn>;
  let mockFixBasicData: ReturnType<typeof vi.fn>;
  let mockFixExtendedData: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockCheckBasicData = vi.fn();
    mockCheckExtendedData = vi.fn();
    mockFixBasicData = vi.fn();
    mockFixExtendedData = vi.fn();
  });

  describe("B15: Data already complete - should reject retry", () => {
    it("should return error when both basicData and extendedData are valid", async () => {
      // Arrange
      mockCheckBasicData.mockResolvedValue({ valid: true });
      mockCheckExtendedData.mockResolvedValue({ valid: true });

      // Act
      const result = await retryDataLogic(
        mockCheckBasicData,
        mockCheckExtendedData,
        mockFixBasicData,
        mockFixExtendedData
      );

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe("Data is already complete. No retry needed.");
      expect(result.basicDataFixed).toBe(false);
      expect(result.extendedDataFixed).toBe(false);
      expect(mockFixBasicData).not.toHaveBeenCalled();
      expect(mockFixExtendedData).not.toHaveBeenCalled();
    });
  });

  describe("B16: Basic data incomplete - should fix only basic data", () => {
    it("should fix basic data when only basicData is invalid", async () => {
      // Arrange
      mockCheckBasicData
        .mockResolvedValueOnce({ valid: false, issues: ["login 字段为空"] })
        .mockResolvedValueOnce({ valid: true });
      mockCheckExtendedData.mockResolvedValue({ valid: true });
      mockFixBasicData.mockResolvedValue({ success: true });

      // Act
      const result = await retryDataLogic(
        mockCheckBasicData,
        mockCheckExtendedData,
        mockFixBasicData,
        mockFixExtendedData
      );

      // Assert
      expect(result.success).toBe(true);
      expect(result.basicDataFixed).toBe(true);
      expect(result.extendedDataFixed).toBe(false);
      expect(result.beforeFix.basicDataValid).toBe(false);
      expect(result.afterFix?.basicDataValid).toBe(true);
      expect(mockFixBasicData).toHaveBeenCalled();
      expect(mockFixExtendedData).not.toHaveBeenCalled();
    });
  });

  describe("B17: Extended data incomplete - should fix only extended data", () => {
    it("should fix extended data when only extendedData is invalid", async () => {
      // Arrange
      mockCheckBasicData.mockResolvedValue({ valid: true });
      mockCheckExtendedData.mockResolvedValue({
        valid: false,
        issues: ["recentRepositoriesData 字段为 null"],
      });
      mockFixExtendedData.mockResolvedValue(undefined);

      // Act
      const result = await retryDataLogic(
        mockCheckBasicData,
        mockCheckExtendedData,
        mockFixBasicData,
        mockFixExtendedData
      );

      // Assert
      expect(result.success).toBe(true);
      expect(result.basicDataFixed).toBe(false);
      expect(result.extendedDataFixed).toBe(true);
      expect(result.beforeFix.extendedDataValid).toBe(false);
      expect(mockFixBasicData).not.toHaveBeenCalled();
      expect(mockFixExtendedData).toHaveBeenCalled();
    });
  });

  describe("B18: Both data incomplete - should fix both", () => {
    it("should fix both basic and extended data when both are invalid", async () => {
      // Arrange
      mockCheckBasicData
        .mockResolvedValueOnce({ valid: false, issues: ["commits 字段为 null"] })
        .mockResolvedValueOnce({ valid: true });
      mockCheckExtendedData.mockResolvedValue({
        valid: false,
        issues: ["commitsData 字段为 null"],
      });
      mockFixBasicData.mockResolvedValue({ success: true });
      mockFixExtendedData.mockResolvedValue(undefined);

      // Act
      const result = await retryDataLogic(
        mockCheckBasicData,
        mockCheckExtendedData,
        mockFixBasicData,
        mockFixExtendedData
      );

      // Assert
      expect(result.success).toBe(true);
      expect(result.basicDataFixed).toBe(true);
      expect(result.extendedDataFixed).toBe(true);
      expect(mockFixBasicData).toHaveBeenCalled();
      expect(mockFixExtendedData).toHaveBeenCalled();
    });
  });

  describe("B19: Specify fixBasicData parameter", () => {
    it("should fix only basic data when fixBasicData is true", async () => {
      // Arrange
      mockCheckBasicData
        .mockResolvedValueOnce({ valid: false, issues: ["login 字段为空"] })
        .mockResolvedValueOnce({ valid: true });
      mockCheckExtendedData.mockResolvedValue({
        valid: false,
        issues: ["commitsData 字段为 null"],
      });
      mockFixBasicData.mockResolvedValue({ success: true });

      // Act
      const result = await retryDataLogic(
        mockCheckBasicData,
        mockCheckExtendedData,
        mockFixBasicData,
        mockFixExtendedData,
        { fixBasicData: true }
      );

      // Assert
      expect(result.basicDataFixed).toBe(true);
      expect(result.extendedDataFixed).toBe(false);
      expect(mockFixBasicData).toHaveBeenCalled();
      expect(mockFixExtendedData).not.toHaveBeenCalled();
    });
  });

  describe("B20: Specify fixExtendedData parameter", () => {
    it("should fix only extended data when fixExtendedData is true", async () => {
      // Arrange
      mockCheckBasicData.mockResolvedValue({ valid: false, issues: ["login 字段为空"] });
      mockCheckExtendedData.mockResolvedValue({
        valid: false,
        issues: ["commitsData 字段为 null"],
      });
      mockFixExtendedData.mockResolvedValue(undefined);

      // Act
      const result = await retryDataLogic(
        mockCheckBasicData,
        mockCheckExtendedData,
        mockFixBasicData,
        mockFixExtendedData,
        { fixExtendedData: true }
      );

      // Assert
      expect(result.basicDataFixed).toBe(false);
      expect(result.extendedDataFixed).toBe(true);
      expect(mockFixBasicData).not.toHaveBeenCalled();
      expect(mockFixExtendedData).toHaveBeenCalled();
    });
  });

  describe("B21: Empty options - should auto-fix all incomplete data", () => {
    it("should fix all incomplete data when options are empty", async () => {
      // Arrange
      mockCheckBasicData
        .mockResolvedValueOnce({ valid: false, issues: ["login 字段为空"] })
        .mockResolvedValueOnce({ valid: true });
      mockCheckExtendedData.mockResolvedValue({
        valid: false,
        issues: ["commitsData 字段为 null"],
      });
      mockFixBasicData.mockResolvedValue({ success: true });
      mockFixExtendedData.mockResolvedValue(undefined);

      // Act
      const result = await retryDataLogic(
        mockCheckBasicData,
        mockCheckExtendedData,
        mockFixBasicData,
        mockFixExtendedData,
        {}
      );

      // Assert
      expect(result.basicDataFixed).toBe(true);
      expect(result.extendedDataFixed).toBe(true);
    });
  });
});

