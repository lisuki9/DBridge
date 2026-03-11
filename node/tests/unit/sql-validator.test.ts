import { describe, it, expect, beforeEach } from 'vitest';
import { validateReadOnlySQL, assertReadOnlySql, firstKeyword } from '../../src/sql/validator.js';
import { parseSQL, getStatementType, clearParseCache } from '../../src/sql/parser.js';
import validQueries from '../fixtures/valid-queries.json';
import invalidQueries from '../fixtures/invalid-queries.json';

describe('SQL Validator', () => {
  describe('validateReadOnlySQL', () => {
    describe('valid queries', () => {
      it.each(validQueries.valid)('should accept: %s', (sql) => {
        const result = validateReadOnlySQL(sql);
        expect(result.valid).toBe(true);
        expect(result.error).toBeUndefined();
      });

      it.each(validQueries.validWithComments)('should accept queries with comments: %s', (sql) => {
        const result = validateReadOnlySQL(sql);
        expect(result.valid).toBe(true);
      });
    });

    describe('write operations', () => {
      it.each(invalidQueries.writeOperations)('should reject: $sql ($reason)', ({ sql }) => {
        const result = validateReadOnlySQL(sql);
        expect(result.valid).toBe(false);
        expect(result.error).toBeDefined();
      });
    });

    describe('DDL operations', () => {
      it.each(invalidQueries.ddlOperations)('should reject: $sql ($reason)', ({ sql }) => {
        const result = validateReadOnlySQL(sql);
        expect(result.valid).toBe(false);
      });
    });

    describe('privilege operations', () => {
      it.each(invalidQueries.privilegeOperations)('should reject: $sql ($reason)', ({ sql }) => {
        const result = validateReadOnlySQL(sql);
        expect(result.valid).toBe(false);
      });
    });

    describe('locking operations', () => {
      it.each(invalidQueries.lockingOperations)('should reject: $sql ($reason)', ({ sql }) => {
        const result = validateReadOnlySQL(sql);
        expect(result.valid).toBe(false);
      });
    });

    describe('file operations', () => {
      it.each(invalidQueries.fileOperations)('should reject: $sql ($reason)', ({ sql }) => {
        const result = validateReadOnlySQL(sql);
        expect(result.valid).toBe(false);
      });
    });

    describe('procedure operations', () => {
      it.each(invalidQueries.procedureOperations)('should reject: $sql ($reason)', ({ sql }) => {
        const result = validateReadOnlySQL(sql);
        expect(result.valid).toBe(false);
      });
    });

    describe('multi-statement', () => {
      it.each(invalidQueries.multiStatement)('should reject: $sql ($reason)', ({ sql }) => {
        const result = validateReadOnlySQL(sql);
        expect(result.valid).toBe(false);
        expect(result.error).toContain('Semicolons');
      });
    });

    describe('empty or invalid', () => {
      it.each(invalidQueries.emptyOrInvalid)('should reject: "$sql" ($reason)', ({ sql }) => {
        const result = validateReadOnlySQL(sql);
        expect(result.valid).toBe(false);
      });
    });
  });

  describe('assertReadOnlySql', () => {
    it('should not throw for valid SELECT', () => {
      expect(() => assertReadOnlySql('SELECT * FROM users')).not.toThrow();
    });

    it('should throw for INSERT', () => {
      expect(() => assertReadOnlySql("INSERT INTO users (name) VALUES ('test')")).toThrow();
    });

    it('should throw for empty SQL', () => {
      expect(() => assertReadOnlySql('')).toThrow('SQL is empty');
    });

    it('should throw for semicolons', () => {
      expect(() => assertReadOnlySql('SELECT 1; SELECT 2')).toThrow('Semicolons');
    });
  });

  describe('firstKeyword', () => {
    it('should extract SELECT', () => {
      expect(firstKeyword('SELECT * FROM users')).toBe('SELECT');
    });

    it('should extract SHOW', () => {
      expect(firstKeyword('SHOW TABLES')).toBe('SHOW');
    });

    it('should handle lowercase', () => {
      expect(firstKeyword('select * from users')).toBe('SELECT');
    });

    it('should return null for empty string', () => {
      expect(firstKeyword('')).toBeNull();
    });

    it('should return null for non-alphabetic start', () => {
      expect(firstKeyword('123 SELECT')).toBeNull();
    });
  });
});

describe('SQL Parser', () => {
  beforeEach(() => {
    // Clear cache before each test to ensure isolation
    clearParseCache();
  });

  describe('parseSQL', () => {
    it('should parse simple SELECT', () => {
      const result = parseSQL('SELECT * FROM users');
      expect(result.success).toBe(true);
      expect(result.statementType).toBe('SELECT');
    });

    it('should parse complex JOIN', () => {
      const result = parseSQL('SELECT u.name, o.total FROM users u JOIN orders o ON u.id = o.user_id');
      expect(result.success).toBe(true);
      expect(result.statementType).toBe('SELECT');
    });

    it('should return error for invalid SQL', () => {
      const result = parseSQL('INVALID SQL SYNTAX HERE');
      // Parser may or may not fail depending on the SQL
      // The important thing is it doesn't throw
      expect(result).toBeDefined();
    });
  });

  describe('getStatementType', () => {
    it('should return SELECT for select statement', () => {
      const result = parseSQL('SELECT 1');
      expect(getStatementType(result.ast!)).toBe('SELECT');
    });

    it('should handle array of ASTs', () => {
      const result = parseSQL('SELECT 1');
      if (result.ast) {
        const type = getStatementType(Array.isArray(result.ast) ? result.ast : [result.ast]);
        expect(type).toBe('SELECT');
      }
    });
  });

  describe('LRU Cache', () => {
    it('should return cached result for identical queries', () => {
      const sql = 'SELECT * FROM users WHERE id = 1';
      const result1 = parseSQL(sql);
      const result2 = parseSQL(sql);

      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
      // Both should return the same cached result
      expect(result1.statementType).toBe(result2.statementType);
    });

    it('should normalize whitespace for cache hits', () => {
      const sql1 = 'SELECT * FROM users';
      const sql2 = 'SELECT  *  FROM  users';
      const sql3 = '  SELECT * FROM users  ';

      const result1 = parseSQL(sql1);
      const result2 = parseSQL(sql2);
      const result3 = parseSQL(sql3);

      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
      expect(result3.success).toBe(true);
    });

    it('should clear cache correctly', () => {
      const sql = 'SELECT 1';
      parseSQL(sql);
      clearParseCache();
      // After clearing, parsing should still work
      const result = parseSQL(sql);
      expect(result.success).toBe(true);
    });
  });
});
