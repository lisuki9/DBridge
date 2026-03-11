/**
 * SQL Module - AST-based SQL parsing and validation
 *
 * Features:
 * - LRU-cached SQL parsing for performance
 * - AST-based read-only validation
 * - Defense-in-depth with regex fallback
 */
export { parseSQL, getStatementType, hasClause, astToSQL, getParserInstance, clearParseCache, type ParseResult } from './parser.js';
export { validateReadOnlySQL, assertReadOnlySql, firstKeyword, type ValidationResult } from './validator.js';
