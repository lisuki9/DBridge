# DBridge - 아키텍처 문서

[English](./ARCHITECTURE.en.md) | [日本語](./ARCHITECTURE.ja.md) | 한국어 | [简体中文](./ARCHITECTURE.md)

---

## 목차

- [프로젝트 개요](#프로젝트-개요)
- [시스템 아키텍처](#시스템-아키텍처)
- [핵심 모듈](#핵심-모듈)
- [데이터 흐름](#데이터-흐름)
- [보안 메커니즘](#보안-메커니즘)
- [디자인 패턴](#디자인-패턴)
- [성능 최적화](#성능-최적화)

---

## 프로젝트 개요

DBridge는 AI 어시스턴트를 위해 설계된 안전한 데이터베이스 MCP(Model Context Protocol) 서버입니다. AI가 읽기 전용 쿼리만 실행할 수 있고 데이터를 수정하거나 삭제할 수 없도록 보안 레이어를 제공합니다.

### 기술 스택

| 레이어                | 기술                                             |
| --------------------- | ------------------------------------------------ |
| MCP 서버              | Node.js + TypeScript + @modelcontextprotocol/sdk |
| 데이터베이스 드라이버 | mysql2/promise                                   |
| 로컬 스토리지         | SQLite (sql.js)                                  |
| 암호화                | AES-256-GCM + scrypt                             |
| 데스크톱 앱           | Electron + React + Ant Design                    |
| 상태 관리             | Zustand                                          |
| 빌드 도구             | Vite + esbuild                                   |

---

## 시스템 아키텍처

```
┌─────────────────────────────────────────────────────────────────┐
│                    AI 어시스턴트 (Claude/Kiro/Codex)             │
└─────────────────────────────────────────────────────────────────┘
                                    │
                                    │ MCP Protocol (stdio)
                                    ▼
┌─────────────────────────────────────────────────────────────────┐
│                         MCP 서버 (Node.js)                       │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │ SQL         │  │ 연결 풀     │  │ 설정 로더               │  │
│  │ 검증기      │  │ (mysql2)    │  │ (SQLite/JSON/ENV)       │  │
│  │ (AST 파싱)  │  │             │  │                         │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                                    │
                                    │ MySQL Protocol
                                    ▼
┌─────────────────────────────────────────────────────────────────┐
│                         MySQL 데이터베이스                       │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                    Electron 데스크톱 앱 (선택사항)               │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                    렌더러 프로세스 (React)                │    │
│  │  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────────┐   │    │
│  │  │연결 관리 │ │프로필   │ │내보내기  │ │ SQL 코치    │   │    │
│  │  └─────────┘ └─────────┘ └─────────┘ └─────────────┘   │    │
│  └─────────────────────────────────────────────────────────┘    │
│                              │ IPC                               │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                    메인 프로세스 (Electron)               │    │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │    │
│  │  │ 스토리지    │  │ MCP 프로세스 │  │ 보안 유틸리티   │  │    │
│  │  │ 서비스      │  │ 매니저       │  │ (검증)          │  │    │
│  │  └─────────────┘  └─────────────┘  └─────────────────┘  │    │
│  └─────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
```

---

## 핵심 모듈

### 1. MCP 서버 (`node/src/index.ts`)

MCP 서버는 Model Context Protocol 사양을 구현하는 핵심 컴포넌트입니다.

```typescript
// 서버 초기화
const server = new Server(
  { name: 'mysql-readonly', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

// 도구 등록
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    { name: 'mysql_list_connections', ... },
    { name: 'mysql_list_schemas', ... },
    { name: 'mysql_list_tables', ... },
    { name: 'mysql_describe_table', ... },
    { name: 'mysql_query', ... },
    { name: 'mysql_query_page', ... },
    { name: 'mysql_explain_json', ... },
  ]
}));
```

#### 제공되는 MCP 도구

| 도구                     | 기능                  | 매개변수                                  |
| ------------------------ | --------------------- | ----------------------------------------- |
| `mysql_list_connections` | 모든 구성된 연결 나열 | 없음                                      |
| `mysql_list_schemas`     | 데이터베이스 나열     | `connection?`                             |
| `mysql_list_tables`      | 테이블 및 뷰 나열     | `schema`, `connection?`                   |
| `mysql_describe_table`   | 테이블 구조 가져오기  | `schema`, `table`, `connection?`          |
| `mysql_query`            | 읽기 전용 쿼리 실행   | `sql`, `connection?`                      |
| `mysql_query_page`       | 페이지네이션 쿼리     | `sql`, `limit?`, `offset?`, `connection?` |
| `mysql_explain_json`     | 실행 계획 분석        | `sql`, `connection?`                      |

### 2. SQL 검증기 (`node/src/sql/validator.ts`)

SQL 검증기는 읽기 전용 쿼리만 실행될 수 있도록 다층 보안 검사를 구현합니다.

```typescript
// 검증 흐름
export function validateReadOnlySQL(sql: string): ValidationResult {
  // 1. 전처리: 주석 제거, 공백 정규화
  const normalized = normalizeSQL(sql);

  // 2. 세미콜론 검사 (다중 문장 방지)
  if (normalized.includes(';')) {
    return { valid: false, error: 'Semicolons are not allowed' };
  }

  // 3. AST 파싱 검증
  const parseResult = parseSQL(normalized);
  if (parseResult.success && parseResult.ast) {
    return validateAST(parseResult, normalized);
  }

  // 4. 폴백: 키워드 검증
  return validateByKeyword(normalized);
}
```

#### 허용되는 문장 유형

```typescript
const ALLOWED_TYPES = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'USE']);
```

#### 금지되는 문장 유형 (23가지)

```typescript
const FORBIDDEN_TYPES = new Set([
  'INSERT',
  'UPDATE',
  'DELETE',
  'REPLACE', // 쓰기 작업
  'ALTER',
  'DROP',
  'CREATE',
  'TRUNCATE', // DDL
  'GRANT',
  'REVOKE',
  'RENAME', // 권한
  'LOCK',
  'UNLOCK', // 잠금
  'CALL',
  'PREPARE',
  'EXECUTE',
  'DEALLOCATE', // 저장 프로시저
  'LOAD',
  'HANDLER', // 파일 작업
  'ANALYZE',
  'OPTIMIZE',
  'REPAIR', // 유지보수
  'SHUTDOWN',
  'KILL', // 관리
  'SET',
  'COMMIT',
  'ROLLBACK', // 트랜잭션
]);
```

### 3. SQL 파서 (`node/src/sql/parser.ts`)

SQL 파서는 `node-sql-parser`를 사용하여 AST 파싱을 수행하고 LRU 캐시 최적화를 구현합니다.

```typescript
// LRU 캐시 구현
class LRUCache<K, V> {
  private cache = new Map<K, V>();
  private readonly maxSize: number;

  get(key: K): V | undefined {
    const value = this.cache.get(key);
    if (value !== undefined) {
      // 끝으로 이동 (가장 최근 사용)
      this.cache.delete(key);
      this.cache.set(key, value);
    }
    return value;
  }

  set(key: K, value: V): void {
    if (this.cache.size >= this.maxSize) {
      // 가장 오래된 항목 삭제
      const firstKey = this.cache.keys().next().value;
      this.cache.delete(firstKey);
    }
    this.cache.set(key, value);
  }
}

// SQL 파싱 결과 캐시
const parseCache = new LRUCache<string, ParseResult>(100);
```

### 4. 설정 로더 (`node/src/config.ts`)

설정 로더는 우선순위에 따라 여러 설정 소스를 지원합니다.

```typescript
// 설정 우선순위 (높음에서 낮음)
// 1. SQLite 데이터베이스 (MCP_CONFIG_DB + MCP_PROFILE)
// 2. JSON 파일 (MYSQL_CONNECTIONS_FILE)
// 3. JSON 환경 변수 (MYSQL_CONNECTIONS)
// 4. 개별 환경 변수 (MYSQL_HOST, MYSQL_USER, ...)

export async function loadConfig(): Promise<MysqlServerConfig> {
  // SQLite 설정
  if (process.env.MCP_CONFIG_DB && process.env.MCP_PROFILE) {
    return loadFromSqlite(
      process.env.MCP_CONFIG_DB,
      process.env.MCP_PROFILE,
      process.env.MCP_MASTER_KEY_FILE,
    );
  }

  // JSON 파일 설정
  if (process.env.MYSQL_CONNECTIONS_FILE) {
    return loadFromJsonFile(process.env.MYSQL_CONNECTIONS_FILE);
  }

  // 환경 변수 설정
  return loadFromEnv();
}
```

### 5. 스토리지 서비스 (`node/src/storage/`)

#### 암호화 모듈 (`crypto.ts`)

```typescript
// 암호화 알고리즘 설정
const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32; // 256 bits
const IV_LENGTH = 16; // 128 bits
const SALT_LENGTH = 16; // 128 bits
const AUTH_TAG_LENGTH = 16; // 128 bits

// 키 파생
function deriveKey(masterKey: string, salt: Buffer): Buffer {
  return crypto.scryptSync(masterKey, salt, KEY_LENGTH);
}

// 암호화
export function encrypt(plaintext: string, masterKey: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const key = deriveKey(masterKey, salt);
  const iv = crypto.randomBytes(IV_LENGTH);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();

  // 형식: salt:iv:authTag:ciphertext
  return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}
```

#### 데이터베이스 모듈 (`db.ts`)

```sql
-- 연결 테이블
CREATE TABLE connections (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  host TEXT DEFAULT '127.0.0.1',
  port INTEGER DEFAULT 3306,
  username TEXT NOT NULL,
  password_encrypted TEXT,
  database_name TEXT,
  ssl_enabled INTEGER DEFAULT 0,
  ssl_ca_path TEXT,
  pool_size INTEGER DEFAULT 4,
  select_limit INTEGER,
  max_result_rows INTEGER DEFAULT 200,
  query_timeout_ms INTEGER DEFAULT 30000,
  created_at TEXT,
  updated_at TEXT
);

-- 프로필 테이블
CREATE TABLE profiles (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT,
  default_connection_id TEXT,
  created_at TEXT,
  updated_at TEXT,
  FOREIGN KEY (default_connection_id) REFERENCES connections(id)
);

-- 연관 테이블
CREATE TABLE profile_connections (
  profile_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  display_order INTEGER,
  PRIMARY KEY (profile_id, connection_id),
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (connection_id) REFERENCES connections(id) ON DELETE CASCADE
);
```

---

## 데이터 흐름

### 쿼리 실행 흐름

```
┌─────────────┐
│ AI 어시스턴트│
└──────┬──────┘
       │ 1. mysql_query 도구 호출
       ▼
┌─────────────────────────────────────────────────────────────┐
│                      MCP 서버                                │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 2. SQL 검증                                          │    │
│  │    ├─ 주석 제거                                      │    │
│  │    ├─ 세미콜론 검사                                  │    │
│  │    ├─ AST 파싱                                       │    │
│  │    └─ 문장 유형 검증                                 │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                   │
│                          ▼                                   │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 3. 연결 가져오기                                     │    │
│  │    ├─ 풀에서 가져오기                                │    │
│  │    └─ 세션을 읽기 전용으로 설정                      │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                   │
│                          ▼                                   │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 4. 쿼리 실행                                         │    │
│  │    ├─ SQL 실행                                       │    │
│  │    ├─ 결과 행 수 제한                                │    │
│  │    └─ 결과 포맷                                      │    │
│  └─────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
       │
       │ 5. 결과 반환
       ▼
┌─────────────┐
│ AI 어시스턴트│
└─────────────┘
```

---

## 보안 메커니즘

### 4계층 보호 아키텍처

```
┌─────────────────────────────────────────────────────────────┐
│  Layer 1: 데이터베이스 계층                                  │
│  - 읽기 전용 권한 데이터베이스 계정 사용                     │
│  - 가장 중요한 방어선                                        │
├─────────────────────────────────────────────────────────────┤
│  Layer 2: 세션 계층                                          │
│  - SET SESSION TRANSACTION READ ONLY                        │
│  - SET SESSION sql_select_limit = N                         │
├─────────────────────────────────────────────────────────────┤
│  Layer 3: 쿼리 계층                                          │
│  - AST 수준 SQL 검증                                         │
│  - 문장 유형 화이트리스트                                    │
│  - 금지 절 검사                                              │
├─────────────────────────────────────────────────────────────┤
│  Layer 4: 결과 계층                                          │
│  - 반환 행 수 제한 (maxResultRows)                           │
│  - 쿼리 타임아웃 제어 (queryTimeoutMs)                       │
└─────────────────────────────────────────────────────────────┘
```

### 비밀번호 암호화 흐름

```
평문 비밀번호
    │
    ▼
┌─────────────────────────────────┐
│ 1. 랜덤 솔트 생성 (16바이트)     │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 2. scrypt 키 파생                │
│    key = scrypt(masterKey, salt) │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 3. 랜덤 IV 생성 (16바이트)       │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 4. AES-256-GCM 암호화            │
│    cipher = AES-GCM(key, iv, data) │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 5. 출력 형식                     │
│    salt:iv:authTag:ciphertext    │
└─────────────────────────────────┘
```

---

## 디자인 패턴

### 1. 이중 계층 검증 패턴

SQL 검증은 보안을 보장하기 위해 이중 계층 검증을 사용합니다:

```typescript
// 1계층: AST 파싱 검증
const parseResult = parseSQL(sql);
if (parseResult.success) {
  return validateAST(parseResult);
}

// 2계층: 키워드 폴백 검증
return validateByKeyword(sql);
```

### 2. 연결 풀 패턴

```typescript
const pools = new Map<string, PoolEntry>();

interface PoolEntry {
  pool: Pool;
  lastUsed: number;
  healthy: boolean;
}

// 유휴 연결 자동 정리
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of pools) {
    if (now - entry.lastUsed > IDLE_TIMEOUT) {
      entry.pool.end();
      pools.delete(key);
    }
  }
}, CLEANUP_INTERVAL);
```

### 3. 설정 계층화 패턴

```
SQLite 데이터베이스 (최고 우선순위)
    ↓
JSON 파일
    ↓
환경 변수
    ↓
기본값 (최저 우선순위)
```

### 4. IPC 통신 패턴

```typescript
// 렌더러 프로세스
const result = await window.api.connections.list();

// 메인 프로세스
ipcMain.handle('connections:list', async () => {
  try {
    const connections = await storage.listConnections();
    return { success: true, data: connections };
  } catch (error) {
    return createErrorResponse(error);
  }
});
```

---

## 성능 최적화

| 전략           | 위치          | 효과                                  |
| -------------- | ------------- | ------------------------------------- |
| LRU 캐시       | SQL 파서      | 동일 SQL 재파싱 방지                  |
| 연결 풀        | MCP 서버      | 데이터베이스 연결 재사용              |
| 유휴 정리      | 연결 풀       | 미사용 리소스 해제                    |
| sql.js         | 스토리지 계층 | 순수 JavaScript SQLite, 컴파일 불필요 |
| 스트리밍 stdio | MCP 프로토콜  | 메모리 사용량 감소                    |

---

## 요약

DBridge는 다층 보안 아키텍처와 모듈식 설계를 채택합니다:

1. **보안 우선** - 4계층 보호로 읽기 전용 액세스 보장
2. **성능 최적화** - LRU 캐시, 연결 풀, 스트리밍
3. **확장 용이** - 모듈식 설계, 명확한 인터페이스
4. **크로스 플랫폼** - macOS, Windows, Linux 지원
5. **사용자 친화적** - CLI + GUI 이중 인터페이스
6. **표준 준수** - MCP 프로토콜 사양 준수
