/**
 * Data Masking Engine
 *
 * Applies configurable masking rules to query results before they are
 * returned to external AI consumers via MCP.
 */

// ============================================================================
// Types
// ============================================================================

export interface MaskingRule {
  id: string;
  name: string;
  enabled: boolean;
  matchMode: "column" | "pattern" | "column_and_table";
  columnPattern: string | null;
  tablePattern: string | null;
  valuePattern: string | null;
  maskType: "partial" | "replace";
  maskTemplate: string | null;
  replaceWith: string | null;
  preset: string | null;
  priority: number;
}

interface FieldInfo {
  name: string;
  table?: string;
  orgName?: string;
  orgTable?: string;
}

// ============================================================================
// Wildcard Matching
// ============================================================================

/** Convert a comma-separated wildcard pattern string to a list of RegExps. */
function compilePatterns(pattern: string | null): RegExp[] {
  if (!pattern) return [];
  return pattern
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      // Escape regex special chars except *, then convert * to .*
      const escaped = p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
      return new RegExp(`^${escaped}$`, "i");
    });
}

function matchesAny(value: string, patterns: RegExp[]): boolean {
  return patterns.some((re) => re.test(value));
}

// ============================================================================
// Rule Matching
// ============================================================================

interface CompiledRule {
  rule: MaskingRule;
  columnPatterns: RegExp[];
  tablePatterns: RegExp[];
  valueRegex: RegExp | null;
}

function compileRules(rules: MaskingRule[]): CompiledRule[] {
  return rules
    .filter((r) => r.enabled)
    .sort((a, b) => a.priority - b.priority)
    .map((rule) => {
      let valueRegex: RegExp | null = null;
      if (rule.valuePattern) {
        try {
          valueRegex = new RegExp(rule.valuePattern);
        } catch {
          // Invalid regex — skip value matching for this rule
        }
      }
      return {
        rule,
        columnPatterns: compilePatterns(rule.columnPattern),
        tablePatterns: compilePatterns(rule.tablePattern),
        valueRegex,
      };
    });
}

function fieldMatchesRule(fieldName: string, tableName: string | undefined, compiled: CompiledRule): boolean {
  const { rule, columnPatterns, tablePatterns } = compiled;

  if (columnPatterns.length === 0) return false;
  if (!matchesAny(fieldName, columnPatterns)) return false;

  if (rule.matchMode === "column_and_table") {
    if (tablePatterns.length === 0) return false;
    if (!tableName || !matchesAny(tableName, tablePatterns)) return false;
  }

  return true;
}

// ============================================================================
// Value Masking
// ============================================================================

function maskValue(value: unknown, compiled: CompiledRule): unknown {
  if (value === null || value === undefined) return value;

  const str = String(value);
  if (!str) return value;

  const { rule, valueRegex } = compiled;

  // If valuePattern is set, check if value matches
  if (valueRegex && !valueRegex.test(str)) return value;

  if (rule.maskType === "replace") {
    return rule.replaceWith ?? "***";
  }

  // partial masking
  if (rule.maskTemplate && valueRegex) {
    try {
      return str.replace(valueRegex, rule.maskTemplate);
    } catch {
      return rule.replaceWith ?? "***";
    }
  }

  // Fallback partial: keep first and last char, mask middle
  if (str.length <= 2) return "*".repeat(str.length);
  return str[0] + "*".repeat(str.length - 2) + str[str.length - 1];
}

// ============================================================================
// Public API
// ============================================================================

/** Pre-compile rules once for repeated use across queries. */
export function compileMaskingRules(rules: MaskingRule[]): CompiledRule[] {
  return compileRules(rules);
}

/**
 * Apply masking rules to SQL query result rows.
 * Mutates rows in-place for performance and returns the same array.
 */
export function applyMasking(
  rows: Record<string, unknown>[],
  fields: FieldInfo[],
  compiled: CompiledRule[],
): Record<string, unknown>[] {
  if (compiled.length === 0 || rows.length === 0 || fields.length === 0) return rows;

  // Pre-compute which fields need masking and by which rule (first match wins)
  const fieldRuleMap = new Map<string, CompiledRule>();
  for (const field of fields) {
    for (const cr of compiled) {
      if (fieldMatchesRule(field.name, field.table ?? field.orgTable, cr)) {
        fieldRuleMap.set(field.name, cr);
        break; // first matching rule wins (sorted by priority)
      }
    }
  }

  if (fieldRuleMap.size === 0) return rows;

  for (const row of rows) {
    for (const [fieldName, cr] of fieldRuleMap) {
      if (fieldName in row) {
        row[fieldName] = maskValue(row[fieldName], cr);
      }
    }
  }

  return rows;
}

/**
 * Apply masking to MongoDB documents (flat key matching).
 */
export function applyMaskingToDocuments(
  docs: Record<string, unknown>[],
  compiled: CompiledRule[],
): Record<string, unknown>[] {
  if (compiled.length === 0 || docs.length === 0) return docs;

  for (const doc of docs) {
    for (const key of Object.keys(doc)) {
      for (const cr of compiled) {
        if (cr.columnPatterns.length > 0 && matchesAny(key, cr.columnPatterns)) {
          doc[key] = maskValue(doc[key], cr);
          break;
        }
      }
    }
  }

  return docs;
}
