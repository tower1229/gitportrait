/**
 * Rule Loader Tests
 *
 * 测试规则加载器和验证器功能
 */

import { describe, it, expect } from "vitest";
import {
  validateRulesConfig,
  type RulesConfig,
  type RuleDefinition,
} from "@/services/github/architecture/rule-loader";

describe("Rule Loader - Node.js Rule Optimization", () => {
  describe("B1: 规则验证器应拒绝同时定义 conditions 和 any_of", () => {
    it("应该返回验证错误当 conditions 和 any_of 同时存在", () => {
      const config: RulesConfig = {
        version: "1.0",
        taxonomyVersion: "1.1.0",
        rules: [
          {
            id: "test_rule",
            signal: {
              name: "Test",
              category: "test",
              taxonomyVersion: "1.1.0",
            },
            conditions: {
              dependencies_any: ["test"],
            },
            any_of: [
              {
                dependencies_any: ["test"],
              },
            ],
          },
        ],
      };

      const result = validateRulesConfig(config);

      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        "Rule[0]: conditions and any_of cannot both be defined"
      );
    });
  });

  describe("B2: 规则验证器应拒绝 any_of 为空数组", () => {
    it("应该返回验证错误当 any_of 为空数组", () => {
      const config: RulesConfig = {
        version: "1.0",
        taxonomyVersion: "1.1.0",
        rules: [
          {
            id: "test_rule",
            signal: {
              name: "Test",
              category: "test",
              taxonomyVersion: "1.1.0",
            },
            any_of: [],
          },
        ],
      };

      const result = validateRulesConfig(config);

      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        "Rule[0].any_of: Must be a non-empty array"
      );
    });
  });

  describe("规则验证器应验证 any_of 中的条件组", () => {
    it("应该验证 any_of 中每个条件组的类型", () => {
      const config: RulesConfig = {
        version: "1.0",
        taxonomyVersion: "1.1.0",
        rules: [
          {
            id: "test_rule",
            signal: {
              name: "Test",
              category: "test",
              taxonomyVersion: "1.1.0",
            },
            any_of: [
              {
                dependencies_any: "not-an-array" as any,
              },
            ],
          },
        ],
      };

      const result = validateRulesConfig(config);

      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        "Rule[0].any_of[0].dependencies_any: Must be an array"
      );
    });
  });

  describe("规则验证器应接受有效的 any_of 规则", () => {
    it("应该通过验证当 any_of 规则有效", () => {
      const config: RulesConfig = {
        version: "1.0",
        taxonomyVersion: "1.1.0",
        rules: [
          {
            id: "test_rule",
            signal: {
              name: "Test",
              category: "test",
              taxonomyVersion: "1.1.0",
            },
            any_of: [
              {
                dependencies_any: ["express"],
              },
              {
                files_exist: ["server.js"],
              },
            ],
          },
        ],
      };

      const result = validateRulesConfig(config);

      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });
  });
});

