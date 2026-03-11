/**
 * SQL Validator - AST-based SQL validation for read-only enforcement
 */
import { parseSQL, hasClause, type ParseResult, type SqlDialect } from './parser.js';

export interface ValidationResult {
  valid: boolean;
  error?: string;
  details?: {
    statementType: string;
    originalSQL: string;
  };
}

// Allowed statement types for read-only operations
const ALLOWED_TYPES = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'USE']);

// Forbidden statement types (write operations)
const FORBIDDEN_TYPES = new Set([
  'INSERT', 'UPDATE', 'DELETE', 'REPLACE',
  'ALTER', 'DROP', 'CREATE', 'TRUNCATE',
  'GRANT', 'REVOKE', 'RENAME',
  'LOCK', 'UNLOCK',
  'CALL', 'PREPARE', 'EXECUTE', 'DEALLOCATE',
  'LOAD', 'HANDLER',
  'ANALYZE', 'OPTIMIZE', 'REPAIR',
  'SHUTDOWN', 'KILL',
  'SET', 'COMMIT', 'ROLLBACK', 'START', 'BEGIN',
]);

// Forbidden clauses that could cause side effects
const FORBIDDEN_CLAUSES = [
  // SELECT ... INTO (tables / variables / files) can have side effects.
  'INTO',
  'FOR UPDATE',
  'LOCK IN SHARE MODE',
  'INTO OUTFILE',
  'INTO DUMPFILE',
];

// Pre-compiled regex patterns for better performance
const VALIDATOR_PATTERNS = {
  showCreate: /^\s*SHOW\s+CREATE\b/i,
  forbiddenWithCreate: /\b(INSERT|UPDATE|DELETE|REPLACE|ALTER|DROP|CREATE|TRUNCATE|GRANT|REVOKE|RENAME|LOCK|UNLOCK|CALL|PREPARE|EXECUTE|DEALLOCATE|LOAD|HANDLER|ANALYZE|OPTIMIZE|REPAIR|SHUTDOWN)\b/i,
  forbiddenWithoutCreate: /\b(INSERT|UPDATE|DELETE|REPLACE|ALTER|DROP|TRUNCATE|GRANT|REVOKE|RENAME|LOCK|UNLOCK|CALL|PREPARE|EXECUTE|DEALLOCATE|LOAD|HANDLER|ANALYZE|OPTIMIZE|REPAIR|SHUTDOWN)\b/i,
  outfile: /\bINTO\s+(OUTFILE|DUMPFILE)\b/i,
  rowLocking: /\b(FOR\s+UPDATE|LOCK\s+IN\s+SHARE\s+MODE)\b/i,
} as const;

/**
 * Strip leading SQL comments to expose actual query
 */
function stripLeadingComments(sql: string): string {
  let s = sql.trimStart();
  while (true) {
    if (s.startsWith('--')) {
      const newline = s.indexOf('\n');
      if (newline === -1) return '';
      s = s.slice(newline + 1).trimStart();
      continue;
    }
    if (s.startsWith('#')) {
      const newline = s.indexOf('\n');
      if (newline === -1) return '';
      s = s.slice(newline + 1).trimStart();
      continue;
    }
    if (s.startsWith('/*')) {
      const end = s.indexOf('*/');
      if (end === -1) return '';
      s = s.slice(end + 2).trimStart();
      continue;
    }
    return s;
  }
}

/**
 * Extract first keyword from SQL (fallback for unparseable queries)
 */
export function firstKeyword(sql: string): string | null {
  const m = /^[A-Za-z]+/.exec(sql);
  return m ? m[0].toUpperCase() : null;
}

/**
 * Validate SQL is read-only using AST parsing
 * Falls back to regex-based validation if AST parsing fails
 */
export function validateReadOnlySQL(sql: string, options?: { dialect?: SqlDialect }): ValidationResult {
  // Basic validation
  if (!sql || !sql.trim()) {
    return { valid: false, error: 'SQL is empty' };
  }

  // Disallow semicolons to prevent multi-statement attacks
  if (sql.includes(';')) {
    return { valid: false, error: 'Semicolons are not allowed (single statement only)' };
  }

  const normalizedSQL = stripLeadingComments(sql);
  if (!normalizedSQL) {
    return { valid: false, error: 'SQL contains only comments' };
  }

  // Try AST-based validation first
  const parseResult = parseSQL(normalizedSQL, { dialect: options?.dialect });

  if (parseResult.success && parseResult.ast) {
    return validateAST(parseResult, normalizedSQL);
  }

  // Fallback to keyword-based validation for unparseable queries
  // (e.g., SHOW commands that node-sql-parser may not fully support)
  return validateByKeyword(normalizedSQL);
}

/**
 * Validate using parsed AST
 */
function validateAST(parseResult: ParseResult, originalSQL: string): ValidationResult {
  const statementType = parseResult.statementType;

  if (!statementType) {
    return { valid: false, error: 'Unable to determine statement type' };
  }

  // Check if statement type is forbidden
  if (FORBIDDEN_TYPES.has(statementType)) {
    return {
      valid: false,
      error: `Statement type '${statementType}' is not allowed (write operation)`,
    };
  }

  // Check if statement type is allowed
  if (!ALLOWED_TYPES.has(statementType)) {
    // Special handling for WITH (CTE) - check if it's a SELECT
    if (statementType === 'WITH') {
      // WITH queries are allowed if they contain SELECT
      const hasSelect = /\bSELECT\b/i.test(originalSQL);
      if (!hasSelect) {
        return {
          valid: false,
          error: 'WITH queries must contain SELECT',
        };
      }
    } else {
      return {
        valid: false,
        error: `Only read-only statements are allowed (got: ${statementType})`,
      };
    }
  }

  // Check for forbidden clauses
  if (parseResult.ast) {
    for (const clause of FORBIDDEN_CLAUSES) {
      if (hasClause(parseResult.ast, clause)) {
        return {
          valid: false,
          error: `Clause '${clause}' is not allowed`,
        };
      }
    }
  }

  // Additional regex checks for edge cases the parser might miss
  const regexResult = checkForbiddenPatterns(originalSQL);
  if (!regexResult.valid) {
    return regexResult;
  }

  return {
    valid: true,
    details: {
      statementType,
      originalSQL,
    },
  };
}

/**
 * Fallback validation using keyword matching
 */
function validateByKeyword(sql: string): ValidationResult {
  const kw = firstKeyword(sql);

  if (!kw) {
    return { valid: false, error: 'Unable to parse SQL keyword' };
  }

  // Check allowed keywords
  const allowedKeywords = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'WITH']);
  if (!allowedKeywords.has(kw)) {
    return {
      valid: false,
      error: `Only read-only statements are allowed (got: ${kw})`,
    };
  }

  // WITH queries must contain SELECT
  if (kw === 'WITH' && !/\bSELECT\b/i.test(sql)) {
    return {
      valid: false,
      error: 'WITH queries must contain SELECT',
    };
  }

  // Check forbidden patterns
  return checkForbiddenPatterns(sql);
}

/**
 * Check for forbidden patterns using regex (defense in depth)
 */
function checkForbiddenPatterns(sql: string): ValidationResult {
  // Forbidden write operations
  // Special case: "SHOW CREATE ..." is read-only and should be allowed.
  const isShowCreate = VALIDATOR_PATTERNS.showCreate.test(sql);

  const forbiddenRegex = isShowCreate
    ? VALIDATOR_PATTERNS.forbiddenWithoutCreate
    : VALIDATOR_PATTERNS.forbiddenWithCreate;

  if (forbiddenRegex.test(sql)) {
    return {
      valid: false,
      error: 'Statement contains forbidden keywords',
    };
  }

  if (VALIDATOR_PATTERNS.outfile.test(sql)) {
    return {
      valid: false,
      error: 'INTO OUTFILE/DUMPFILE is not allowed',
    };
  }

  // "SELECT ... INTO ..." is not read-only (table creation / variable assignment / file export).
  // Do a lightweight strip of quoted strings/idents to avoid false positives for e.g. SELECT 'into'.
  const stripped = sql
    .replace(/'(?:''|[^'])*'/g, "''")
    .replace(/"(?:""|[^"])*"/g, '""')
    .replace(/`(?:``|[^`])*`/g, '``');
  if (/\bSELECT\b[\s\S]*\bINTO\b/i.test(stripped)) {
    return {
      valid: false,
      error: 'SELECT ... INTO is not allowed',
    };
  }

  if (VALIDATOR_PATTERNS.rowLocking.test(sql)) {
    return {
      valid: false,
      error: 'Row-locking SELECT is not allowed (FOR UPDATE / LOCK IN SHARE MODE)',
    };
  }

  return { valid: true };
}

/**
 * Assert SQL is read-only (throws on invalid)
 * Drop-in replacement for the old assertReadOnlySql function
 */
export function assertReadOnlySql(sql: string, options?: { dialect?: SqlDialect }): void {
  const result = validateReadOnlySQL(sql, options);
  if (!result.valid) {
    throw new Error(result.error);
  }
}
