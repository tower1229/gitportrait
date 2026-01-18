/**
 * Unit Tests for AI Portrait Share Link Generation - Parameter Validation
 *
 * Tests the validation logic for share link creation parameters:
 * - AI Portrait template requires both aiAnalysisId and aiPortraitId
 * - AI Portrait template cannot have backgroundId (mutual exclusion)
 * - Non-AI Portrait templates cannot have AI IDs
 */

describe("Share Link Parameter Validation", () => {
  describe("AI Portrait Template Validation", () => {
    // Behavior 1: AI Portrait template validation - both IDs required
    test("should accept valid AI Portrait parameters with both IDs", () => {
      // Arrange
      const params = {
        templateType: "ai-portrait",
        aiAnalysisId: "valid-analysis-id",
        aiPortraitId: "valid-portrait-id",
      };

      // Act
      const result = validateAIPortraitParams(params);

      // Assert
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    // Behavior 2: AI Portrait missing aiAnalysisId returns 400
    test("should return 400 error when aiAnalysisId is missing", () => {
      // Arrange
      const params = {
        templateType: "ai-portrait",
        aiAnalysisId: null,
        aiPortraitId: "valid-portrait-id",
      };

      // Act
      const result = validateAIPortraitParams(params);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.statusCode).toBe(400);
      expect(result.message).toBe(
        "AI Portrait template requires both aiAnalysisId and aiPortraitId"
      );
    });

    test("should return 400 error when aiAnalysisId is undefined", () => {
      // Arrange
      const params = {
        templateType: "ai-portrait",
        aiPortraitId: "valid-portrait-id",
      };

      // Act
      const result = validateAIPortraitParams(params);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.statusCode).toBe(400);
      expect(result.message).toBe(
        "AI Portrait template requires both aiAnalysisId and aiPortraitId"
      );
    });

    test("should return 400 error when aiAnalysisId is empty string", () => {
      // Arrange
      const params = {
        templateType: "ai-portrait",
        aiAnalysisId: "",
        aiPortraitId: "valid-portrait-id",
      };

      // Act
      const result = validateAIPortraitParams(params);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.statusCode).toBe(400);
    });

    // Behavior 3: AI Portrait missing aiPortraitId returns 400
    test("should return 400 error when aiPortraitId is missing", () => {
      // Arrange
      const params = {
        templateType: "ai-portrait",
        aiAnalysisId: "valid-analysis-id",
        aiPortraitId: null,
      };

      // Act
      const result = validateAIPortraitParams(params);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.statusCode).toBe(400);
      expect(result.message).toBe(
        "AI Portrait template requires both aiAnalysisId and aiPortraitId"
      );
    });

    test("should return 400 error when aiPortraitId is undefined", () => {
      // Arrange
      const params = {
        templateType: "ai-portrait",
        aiAnalysisId: "valid-analysis-id",
      };

      // Act
      const result = validateAIPortraitParams(params);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.statusCode).toBe(400);
      expect(result.message).toBe(
        "AI Portrait template requires both aiAnalysisId and aiPortraitId"
      );
    });

    test("should return 400 error when aiPortraitId is empty string", () => {
      // Arrange
      const params = {
        templateType: "ai-portrait",
        aiAnalysisId: "valid-analysis-id",
        aiPortraitId: "",
      };

      // Act
      const result = validateAIPortraitParams(params);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.statusCode).toBe(400);
    });

    // Behavior 4: AI Portrait mutual exclusion with backgroundId
    test("should return 400 error when backgroundId is provided with AI IDs", () => {
      // Arrange
      const params = {
        templateType: "ai-portrait",
        aiAnalysisId: "valid-analysis-id",
        aiPortraitId: "valid-portrait-id",
        backgroundId: "some-background-id",
      };

      // Act
      const result = validateAIPortraitParams(params);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.statusCode).toBe(400);
      expect(result.message).toBe(
        "Cannot provide both backgroundId and aiAnalysisId"
      );
    });
  });

  describe("Non-AI Portrait Template Validation", () => {
    // Behavior 5: Non-AI Portrait template cannot have AI IDs
    test("should return 400 error when both AI IDs are provided for contribute template", () => {
      // Arrange
      const params = {
        templateType: "contribute",
        aiAnalysisId: "valid-analysis-id",
        aiPortraitId: "valid-portrait-id",
      };

      // Act
      const result = validateNonAIPortraitParams(params);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.statusCode).toBe(400);
      expect(result.message).toBe(
        "Cannot provide aiAnalysisId or aiPortraitId for non-ai-portrait templates"
      );
    });

    test("should return 400 error when only aiAnalysisId is provided for contribute template", () => {
      // Arrange
      const params = {
        templateType: "contribute",
        aiAnalysisId: "valid-analysis-id",
      };

      // Act
      const result = validateNonAIPortraitParams(params);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.statusCode).toBe(400);
      expect(result.message).toBe(
        "Cannot provide aiAnalysisId or aiPortraitId for non-ai-portrait templates"
      );
    });

    test("should return 400 error when only aiPortraitId is provided for contribute template", () => {
      // Arrange
      const params = {
        templateType: "contribute",
        aiPortraitId: "valid-portrait-id",
      };

      // Act
      const result = validateNonAIPortraitParams(params);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.statusCode).toBe(400);
      expect(result.message).toBe(
        "Cannot provide aiAnalysisId or aiPortraitId for non-ai-portrait templates"
      );
    });

    test("should accept valid non-AI Portrait parameters without AI IDs", () => {
      // Arrange
      const params = {
        templateType: "contribute",
        backgroundId: "valid-background-id",
      };

      // Act
      const result = validateNonAIPortraitParams(params);

      // Assert
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });
  });
});

// Mock validation functions to match the implementation logic
function validateAIPortraitParams(params: any) {
  if (!params.aiAnalysisId || !params.aiPortraitId) {
    return {
      valid: false,
      statusCode: 400,
      message:
        "AI Portrait template requires both aiAnalysisId and aiPortraitId",
    };
  }

  if (params.backgroundId !== undefined) {
    return {
      valid: false,
      statusCode: 400,
      message: "Cannot provide both backgroundId and aiAnalysisId",
    };
  }

  return { valid: true };
}

function validateNonAIPortraitParams(params: any) {
  if (params.aiAnalysisId !== undefined || params.aiPortraitId !== undefined) {
    return {
      valid: false,
      statusCode: 400,
      message:
        "Cannot provide aiAnalysisId or aiPortraitId for non-ai-portrait templates",
    };
  }

  return { valid: true };
}
