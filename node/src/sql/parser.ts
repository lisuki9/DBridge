/**
 * SQL Parser - AST-based SQL parsing using node-sql-parser
 *
 * Performance optimizations:
 * - LRU cache for parsed ASTs (avoids re-parsing identical queries)
 * - Lazy parser initialization
 * - Normalized SQL keys for better cache hit rate
 */
import pkg from 'node-sql-parser';
import type { AST } from 'node-sql-parser';
const { Parser } = pkg;

export type SqlDialect = 'mysql' | 'postgresql' | 'sqlite';

// Lazy-initialized parser instance
let parser: InstanceType<typeof Parser> | null = null;

function getParser(): InstanceType<typeof Parser> {
  if (!parser) {
    parser = new Parser();
  }
  return parser;
}

export interface ParseResult {
  success: boolean;
  ast?: AST | AST[];
  error?: string;
  statementType?: string;
}

/**
 * Simple LRU Cache for parsed SQL results
 * Significantly improves performance for repeated queries
 */
class LRUCache<K, V> {
  private cache = new Map<K, V>();
  private readonly maxSize: number;

  constructor(maxSize: number = 100) {
    this.maxSize = maxSize;
  }

  get(key: K): V | undefined {
    const value = this.cache.get(key);
    if (value !== undefined) {
      // Move to end (most recently used)
      this.cache.delete(key);
      this.cache.set(key, value);
    }
    return value;
  }

  set(key: K, value: V): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxSize) {
      // Remove oldest entry (first item)
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }
    this.cache.set(key, value);
  }

  clear(): void {
    this.cache.clear();
  }

  get size(): number {
    return this.cache.size;
  }
}

// Cache for parsed SQL results - 100 entries should cover most use cases
const parseCache = new LRUCache<string, ParseResult>(100);

function normalizeDialect(dialect?: SqlDialect): SqlDialect {
  return dialect ?? 'mysql';
}

function toParserDatabase(dialect: SqlDialect): 'MySQL' | 'PostgreSQL' | 'SQLite' {
  switch (dialect) {
    case 'postgresql':
      return 'PostgreSQL';
    case 'sqlite':
      return 'SQLite';
    case 'mysql':
    default:
      return 'MySQL';
  }
}

/**
 * Normalize SQL for cache key (collapse whitespace, trim)
 */
function normalizeSQL(sql: string): string {
  return sql.trim().replace(/\s+/g, ' ');
}

/**
 * Parse SQL statement into AST with caching
 */
export function parseSQL(sql: string, options?: { dialect?: SqlDialect }): ParseResult {
  const dialect = normalizeDialect(options?.dialect);
  const normalizedSQL = normalizeSQL(sql);
  const cacheKey = `${dialect}:${normalizedSQL}`;

  // Check cache first
  const cached = parseCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  let result: ParseResult;
  try {
    const ast = getParser().astify(sql, { database: toParserDatabase(dialect) });
    const statementType = getStatementType(ast);
    result = {
      success: true,
      ast,
      statementType,
    };
  } catch (err: any) {
    result = {
      success: false,
      error: err?.message ?? String(err),
    };
  }

  // Cache the result
  parseCache.set(cacheKey, result);
  return result;
}

/**
 * Clear the parse cache (useful for testing or memory management)
 */
export function clearParseCache(): void {
  parseCache.clear();
}

/**
 * Get the statement type from AST
 */
export function getStatementType(ast: AST | AST[]): string | undefined {
  if (Array.isArray(ast)) {
    return ast.length > 0 ? (ast[0] as any)?.type?.toUpperCase() : undefined;
  }
  return (ast as any)?.type?.toUpperCase();
}

/**
 * Check if AST contains specific clause or keyword
 */
export function hasClause(ast: AST | AST[], clause: string): boolean {
  const checkNode = (node: any): boolean => {
    if (!node || typeof node !== 'object') return false;

    // Check for specific clauses
    if (clause === 'FOR UPDATE' && node.for_update) return true;
    if (clause === 'LOCK IN SHARE MODE' && node.lock_in_share_mode) return true;
    if (clause === 'INTO') {
      // node-sql-parser always emits an `into` object for SELECT; detect actual INTO usage.
      const into = node.into;
      if (into && typeof into === 'object' && !Array.isArray(into)) {
        const i = into as { type?: unknown; keyword?: unknown; expr?: unknown };
        if (i.type || i.keyword || i.expr) return true;
      }
    }
    if (clause === 'INTO OUTFILE') {
      const kw = node.into?.keyword;
      if (typeof kw === 'string' && kw.toUpperCase() === 'OUTFILE') return true;
    }
    if (clause === 'INTO DUMPFILE') {
      const kw = node.into?.keyword;
      if (typeof kw === 'string' && kw.toUpperCase() === 'DUMPFILE') return true;
    }

    // Recursively check all properties
    for (const key of Object.keys(node)) {
      const value = node[key];
      if (Array.isArray(value)) {
        for (const item of value) {
          if (checkNode(item)) return true;
        }
      } else if (typeof value === 'object' && value !== null) {
        if (checkNode(value)) return true;
      }
    }
    return false;
  };

  if (Array.isArray(ast)) {
    return ast.some(a => checkNode(a));
  }
  return checkNode(ast);
}

/**
 * Convert AST back to SQL string
 */
/**
 * Convert AST back to SQL string
 */
export function astToSQL(ast: AST | AST[]): string {
  return getParser().sqlify(ast, { database: 'MySQL' });
}

export { getParser as getParserInstance };
