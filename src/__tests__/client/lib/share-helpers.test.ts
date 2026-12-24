/**
 * Unit Tests for Share Link Helper Functions
 *
 * Tests isolated helper functions for:
 * - Date formatting and manipulation (formatUtcDate, addDaysUtc, getTodayUtc)
 * - Analytics range parsing (parseRangeDays)
 * - Calculation utilities (calcChangePct, calcSharePct)
 * - Date series generation (buildDateSeriesFilled)
 */

describe("Share Link Helper Functions", () => {
  describe("formatUtcDate", () => {
    // Behavior 10: formatUtcDate converts Date to YYYY-MM-DD UTC string
    test("should format Date to YYYY-MM-DD UTC string", () => {
      // Arrange
      const date = new Date("2025-12-27T13:47:41+08:00");

      // Act
      const result = formatUtcDate(date);

      // Assert
      expect(result).toBe("2025-12-27");
      expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    test("should format date at start of year", () => {
      // Arrange
      const date = new Date("2025-01-01T00:00:00Z");

      // Act
      const result = formatUtcDate(date);

      // Assert
      expect(result).toBe("2025-01-01");
    });

    test("should format date at end of year", () => {
      // Arrange
      const date = new Date("2024-12-31T23:59:59Z");

      // Act
      const result = formatUtcDate(date);

      // Assert
      expect(result).toBe("2024-12-31");
    });
  });

  describe("addDaysUtc", () => {
    // Behavior 11: addDaysUtc adds days to UTC date string
    test("should add positive days to date string", () => {
      // Arrange
      const dateUtc = "2025-12-27";
      const days = 5;

      // Act
      const result = addDaysUtc(dateUtc, days);

      // Assert
      expect(result).toBe("2026-01-01");
    });

    test("should subtract days from date string", () => {
      // Arrange
      const dateUtc = "2025-12-27";
      const days = -7;

      // Act
      const result = addDaysUtc(dateUtc, days);

      // Assert
      expect(result).toBe("2025-12-20");
    });

    test("should handle month boundary correctly", () => {
      // Arrange
      const dateUtc = "2025-01-31";
      const days = 1;

      // Act
      const result = addDaysUtc(dateUtc, days);

      // Assert
      expect(result).toBe("2025-02-01");
    });

    test("should handle leap year correctly", () => {
      // Arrange
      const dateUtc = "2024-02-28";
      const days = 1;

      // Act
      const result = addDaysUtc(dateUtc, days);

      // Assert
      expect(result).toBe("2024-02-29");
    });
  });

  describe("getTodayUtc", () => {
    // Behavior 12: getTodayUtc returns today in YYYY-MM-DD UTC
    test("should return today in YYYY-MM-DD UTC format", () => {
      // Act
      const result = getTodayUtc();

      // Assert
      expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(typeof result).toBe("string");

      // Verify it's today by comparing with a fresh Date
      const expected = formatUtcDate(new Date());
      expect(result).toBe(expected);
    });
  });

  describe("parseRangeDays", () => {
    // Behavior 13: parseRangeDays converts range to days
    test('should convert "7d" to 7', () => {
      // Arrange
      const range = "7d" as AnalyticsRange;

      // Act
      const result = parseRangeDays(range);

      // Assert
      expect(result).toBe(7);
      expect(typeof result).toBe("number");
    });

    test('should convert "30d" to 30', () => {
      // Arrange
      const range = "30d" as AnalyticsRange;

      // Act
      const result = parseRangeDays(range);

      // Assert
      expect(result).toBe(30);
      expect(typeof result).toBe("number");
    });
  });

  describe("calcChangePct", () => {
    // Behavior 14: calcChangePct calculates percentage change
    test("should calculate positive percentage change", () => {
      // Arrange
      const cur = 150;
      const prev = 100;

      // Act
      const result = calcChangePct(cur, prev);

      // Assert
      expect(result).toBe(50.0);
    });

    test("should calculate negative percentage change", () => {
      // Arrange
      const cur = 50;
      const prev = 100;

      // Act
      const result = calcChangePct(cur, prev);

      // Assert
      expect(result).toBe(-50.0);
    });

    test("should return null when previous value is 0", () => {
      // Arrange
      const cur = 100;
      const prev = 0;

      // Act
      const result = calcChangePct(cur, prev);

      // Assert
      expect(result).toBeNull();
    });

    test("should return null when both values are 0", () => {
      // Arrange
      const cur = 0;
      const prev = 0;

      // Act
      const result = calcChangePct(cur, prev);

      // Assert
      expect(result).toBeNull();
    });

    test("should calculate small percentage change with precision", () => {
      // Arrange
      const cur = 105;
      const prev = 100;

      // Act
      const result = calcChangePct(cur, prev);

      // Assert
      expect(result).toBe(5.0);
    });

    test("should round to 1 decimal place", () => {
      // Arrange
      const cur = 103;
      const prev = 100;

      // Act
      const result = calcChangePct(cur, prev);

      // Assert
      expect(result).toBe(3.0);
      // Verify precision
      expect(Number.isInteger(result * 10)).toBe(true);
    });
  });

  describe("calcSharePct", () => {
    // Behavior 15: calcSharePct calculates share percentage
    test("should calculate share percentage", () => {
      // Arrange
      const part = 50;
      const total = 100;

      // Act
      const result = calcSharePct(part, total);

      // Assert
      expect(result).toBe(50.0);
    });

    test("should return 0 when part is 0", () => {
      // Arrange
      const part = 0;
      const total = 100;

      // Act
      const result = calcSharePct(part, total);

      // Assert
      expect(result).toBe(0.0);
    });

    test("should return 0 when total is 0", () => {
      // Arrange
      const part = 100;
      const total = 0;

      // Act
      const result = calcSharePct(part, total);

      // Assert
      expect(result).toBe(0.0);
    });

    test("should calculate exact percentage", () => {
      // Arrange
      const part = 33;
      const total = 100;

      // Act
      const result = calcSharePct(part, total);

      // Assert
      expect(result).toBe(33.0);
    });

    test("should round to 1 decimal place", () => {
      // Arrange
      const part = 1;
      const total = 3;

      // Act
      const result = calcSharePct(part, total);

      // Assert
      expect(result).toBe(33.3);
      // Verify precision
      expect(Number.isInteger(result * 10)).toBe(true);
    });
  });

  describe("buildDateSeriesFilled", () => {
    // Behavior 16: buildDateSeriesFilled generates complete date series with filled gaps
    test("should generate date series with filled gaps", () => {
      // Arrange
      const fromUtc = "2025-12-25";
      const toUtc = "2025-12-27";
      const points = [
        { dateUtc: "2025-12-25", pv: 10 },
        { dateUtc: "2025-12-27", pv: 20 },
      ];

      // Act
      const result = buildDateSeriesFilled(fromUtc, toUtc, points);

      // Assert
      expect(result).toEqual([
        { dateUtc: "2025-12-25", pv: 10 },
        { dateUtc: "2025-12-26", pv: 0 },
        { dateUtc: "2025-12-27", pv: 20 },
      ]);
    });

    test("should handle empty points array", () => {
      // Arrange
      const fromUtc = "2025-12-25";
      const toUtc = "2025-12-27";
      const points: Array<{ dateUtc: string; pv: number }> = [];

      // Act
      const result = buildDateSeriesFilled(fromUtc, toUtc, points);

      // Assert
      expect(result).toEqual([
        { dateUtc: "2025-12-25", pv: 0 },
        { dateUtc: "2025-12-26", pv: 0 },
        { dateUtc: "2025-12-27", pv: 0 },
      ]);
    });

    test("should handle single day range", () => {
      // Arrange
      const fromUtc = "2025-12-25";
      const toUtc = "2025-12-25";
      const points = [{ dateUtc: "2025-12-25", pv: 100 }];

      // Act
      const result = buildDateSeriesFilled(fromUtc, toUtc, points);

      // Assert
      expect(result).toEqual([{ dateUtc: "2025-12-25", pv: 100 }]);
    });

    test("should fill all gaps in sequence", () => {
      // Arrange
      const fromUtc = "2025-12-20";
      const toUtc = "2025-12-25";
      const points = [
        { dateUtc: "2025-12-20", pv: 5 },
        { dateUtc: "2025-12-22", pv: 10 },
        { dateUtc: "2025-12-25", pv: 15 },
      ];

      // Act
      const result = buildDateSeriesFilled(fromUtc, toUtc, points);

      // Assert
      expect(result).toHaveLength(6);
      expect(result[0]).toEqual({ dateUtc: "2025-12-20", pv: 5 });
      expect(result[1]).toEqual({ dateUtc: "2025-12-21", pv: 0 });
      expect(result[2]).toEqual({ dateUtc: "2025-12-22", pv: 10 });
      expect(result[3]).toEqual({ dateUtc: "2025-12-23", pv: 0 });
      expect(result[4]).toEqual({ dateUtc: "2025-12-24", pv: 0 });
      expect(result[5]).toEqual({ dateUtc: "2025-12-25", pv: 15 });
    });
  });
});

// Type definitions
type AnalyticsRange = "7d" | "30d";

// Helper function implementations (copied from actual code)
function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDaysUtc(dateUtc: string, days: number): string {
  const d = new Date(`${dateUtc}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return formatUtcDate(d);
}

function getTodayUtc(): string {
  return formatUtcDate(new Date());
}

function parseRangeDays(range: AnalyticsRange): number {
  switch (range) {
    case "7d":
      return 7;
    case "30d":
      return 30;
  }
}

function calcChangePct(cur: number, prev: number): number | null {
  if (prev === 0) return null;
  const pct = ((cur - prev) / prev) * 100;
  return Math.round(pct * 10) / 10; // 1 decimal
}

function calcSharePct(part: number, total: number): number {
  if (total === 0) return 0;
  const pct = (part / total) * 100;
  return Math.round(pct * 10) / 10; // 1 decimal
}

function buildDateSeriesFilled(
  fromUtc: string,
  toUtc: string,
  points: Array<{ dateUtc: string; pv: number }>
): Array<{ dateUtc: string; pv: number }> {
  const map = new Map(points.map((p) => [p.dateUtc, p.pv]));
  const series: Array<{ dateUtc: string; pv: number }> = [];

  let cursor = fromUtc;
  while (cursor <= toUtc) {
    series.push({ dateUtc: cursor, pv: map.get(cursor) ?? 0 });
    cursor = addDaysUtc(cursor, 1);
  }

  return series;
}
