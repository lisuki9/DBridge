# MCP MySQL RO - 보안 감사 보고서

[English](../SECURITY.md) | [日本語](./SECURITY.ja.md) | 한국어 | [简体中文](./SECURITY.zh.md)

**버전:** 1.2
**날짜:** 2026-02-16
**감사자:** 보안 검토 에이전트
**상태:** 식별된 모든 문제가 수정됨

---

## 요약

이 문서는 읽기 전용 강제가 적용된 데이터베이스 MCP(Model Context Protocol) 서버인 DBridge 프로젝트의 포괄적인 보안 감사를 제공합니다. 감사는 자격 증명 관리, SQL 인젝션 방지, 파일 시스템 보안, 네트워크 보안 및 종속성 취약점을 다룹니다.

**전체 보안 등급: A (우수)**

식별된 모든 보안 문제가 해결되었습니다. 프로젝트는 현재 랜덤 솔트 생성, 경로 순회 방지, 환경 변수 정리, 로그 필터링, 오류 메시지 정리 및 IPC 매개변수 검증을 포함한 업계 표준 보안 관행을 구현합니다.

---

## 1. 아키텍처 개요

### 기술 스택

- **백엔드:** Node.js + TypeScript + mysql2/promise
- **프론트엔드:** React + Ant Design + Electron
- **스토리지:** SQLite (sql.js) + AES-256-GCM 암호화
- **구성:** JSON/환경 변수

### 보안 핵심 구성 요소

| 구성 요소       | 위치                                    | 목적                              |
| --------------- | --------------------------------------- | --------------------------------- |
| 암호화 모듈     | `electron/src/main/services/storage.ts` | 비밀번호 암호화/복호화            |
| SQL 검증기      | `node/src/sql/validator.ts`             | 읽기 전용 SQL 강제                |
| 구성 로더       | `node/src/config.ts`                    | 경로 검증이 포함된 자격 증명 로딩 |
| 스토리지 서비스 | `electron/src/main/services/storage.ts` | 암호화된 SQLite 스토리지          |
| Electron 메인   | `electron/src/main/index.ts`            | 애플리케이션 보안                 |
| MCP 핸들러      | `electron/src/main/ipc/mcp.ts`          | 환경 정리가 포함된 프로세스 관리  |
| 보안 유틸리티   | `electron/src/main/utils/security.ts`   | 입력 검증 및 오류 정리            |

---

## 2. 적용된 보안 수정 (v1.2)

### 2.1 랜덤 솔트 구현 ✅ 수정됨

**위치:** `electron/src/main/services/storage.ts`, `node/src/config.ts`

**이전 문제:** 모든 키 파생에 고정 솔트 `'mcp-mysql-ro-salt-v1'`이 사용되었습니다.

**적용된 수정:**

```typescript
// 새 형식: salt:iv:authTag:ciphertext (4 부분, 랜덤 솔트)
function encrypt(plaintext: string, masterKey: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH); // 랜덤 16바이트 솔트
  const key = deriveKey(masterKey, salt);
  const iv = crypto.randomBytes(IV_LENGTH);
  // ... 암호화 로직
  return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}
```

**하위 호환성:** 복호화 함수는 새 형식(4 부분)과 레거시 형식(3 부분)을 모두 지원합니다.

---

### 2.2 경로 순회 방지 ✅ 수정됨

**위치:** `node/src/config.ts`

**이전 문제:** `passwordFile`과 `sslCaPath`가 임의의 파일을 읽을 수 있었습니다.

**적용된 수정:**

```typescript
// 보안: 민감한 파일 액세스를 위한 허용 디렉토리
const ALLOWED_SECRET_DIRS = [
  path.join(os.homedir(), '.secrets'),
  path.join(os.homedir(), '.config'),
  path.join(os.homedir(), '.ssh'),
  '/etc/secrets',
  '/etc/ssl',
  '/etc/pki',
];

function validateSecretPath(filePath: string, fieldName: string): string {
  // 경로가 허용된 디렉토리 내에 있는지 검증
  // ".." 디렉토리 순회 시퀀스 방지
}
```

---

### 2.3 환경 변수 정리 ✅ 수정됨

**위치:** `electron/src/main/ipc/mcp.ts`

**이전 문제:** `...process.env`가 모든 환경 변수를 자식 프로세스에 상속했습니다.

**적용된 수정:**

```typescript
function createSanitizedEnv(additionalEnv: Record<string, string>): NodeJS.ProcessEnv {
  // 상속할 안전한 환경 변수 화이트리스트
  const ALLOWED_ENV_VARS = [
    'PATH',
    'HOME',
    'USER',
    'SHELL',
    'LANG',
    'LC_ALL',
    'LC_CTYPE',
    'TERM',
    'NODE_ENV',
    'TMPDIR',
    'TMP',
    'TEMP',
    // 플랫폼별...
  ];
  // 화이트리스트의 환경 변수만 복사
}
```

---

### 2.4 로그 필터링 ✅ 수정됨 (v1.2)

**위치:** `electron/src/main/ipc/mcp.ts`

**이전 문제:** MCP 서버 stdout/stderr에 민감한 정보가 포함될 수 있었습니다.

**적용된 수정:**

```typescript
const SENSITIVE_PATTERNS = [
  /password[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /secret[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /token[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /api[_-]?key[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /mysql:\/\/[^:]+:[^@]+@/gi,
  /MCP_MASTER_KEY[=:]\s*['"]?[^'"\s]+['"]?/gi,
];

function sanitizeLogMessage(message: string): string {
  // 민감한 패턴을 [REDACTED]로 대체
}
```

---

### 2.5 오류 메시지 정리 ✅ 수정됨 (v1.2)

**위치:** `electron/src/main/utils/security.ts`

**이전 문제:** 오류 메시지가 시스템 정보를 유출할 수 있었습니다.

**적용된 수정:**

```typescript
export function sanitizeErrorMessage(error: Error | string): string {
  // 개발 환경: 상세 오류 반환 (비밀번호 편집 포함)
  // 프로덕션 환경: 일반 오류 메시지 반환
  // 오류 코드를 사용자 친화적 메시지로 매핑
}

export function createErrorResponse(error: unknown): { success: false; error: string } {
  // IPC 핸들러용 표준화된 오류 응답
}
```

---

### 2.6 IPC 매개변수 검증 ✅ 수정됨 (v1.2)

**위치:** `electron/src/main/ipc/connections.ts`, `electron/src/main/ipc/profiles.ts`

**이전 문제:** IPC 핸들러에 입력 검증이 없었습니다.

**적용된 수정:**

```typescript
// UUID 검증
export function isValidUUID(str: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
}

// 안전한 식별자 검증
export function isSafeIdentifier(str: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(str) && str.length <= 255;
}

// 연결 입력 검증
export function validateConnectionInput(input: Record<string, unknown>): string | null {
  // name, host, port, username, database 검증
}

// 프로필 입력 검증
export function validateProfileInput(input: Record<string, unknown>): string | null {
  // name, connectionIds, defaultConnectionId 검증
}
```

---

## 3. 보안 강점

### 3.1 암호화 구현 (우수)

**알고리즘:** AES-256-GCM (인증된 암호화)

- 키 길이: 256비트
- IV 길이: 128비트 (암호화마다 랜덤 생성)
- 인증 태그: 128비트

**키 파생:** scrypt (메모리 하드 함수)

- GPU/ASIC 공격에 저항
- 적절한 키 길이 (32바이트)

**파일 권한:**

```typescript
fs.writeFileSync(keyFilePath, masterKey, { mode: 0o600 }); // 소유자만 읽기/쓰기
fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); // 소유자만 액세스
```

### 3.2 SQL 인젝션 방지 (우수)

**다층 방어:**

1. **AST 기반 검증** (`sql/validator.ts`)
   - node-sql-parser를 사용하여 SQL 파싱
   - 화이트리스트에 대해 문장 유형 검증
   - 금지된 절 확인

2. **키워드 화이트리스트:**

   ```typescript
   const ALLOWED_TYPES = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'USE']);
   ```

3. **금지된 작업:**

   ```typescript
   const FORBIDDEN_TYPES = new Set([
     'INSERT',
     'UPDATE',
     'DELETE',
     'REPLACE',
     'ALTER',
     'DROP',
     'CREATE',
     'TRUNCATE',
     'GRANT',
     'REVOKE',
     'RENAME',
     'LOCK',
     'UNLOCK',
     'CALL',
     'PREPARE',
     'EXECUTE',
     'DEALLOCATE',
     'LOAD',
     'HANDLER',
     'ANALYZE',
     'OPTIMIZE',
     'REPAIR',
     'SHUTDOWN',
     'KILL',
     'SET',
     'COMMIT',
     'ROLLBACK',
   ]);
   ```

4. **금지된 절:**
   - `FOR UPDATE` / `LOCK IN SHARE MODE` (행 잠금)
   - `INTO OUTFILE` / `INTO DUMPFILE` (파일 출력)

5. **다중 문장 방지:**

   ```typescript
   if (sql.includes(';')) {
     return { valid: false, error: 'Semicolons are not allowed' };
   }
   ```

6. **연결 강화:**
   ```typescript
   await conn.query('SET SESSION TRANSACTION READ ONLY');
   ```

### 3.3 Electron 보안 (우수)

**보안 구성:**

```typescript
webPreferences: {
  contextIsolation: true,      // 렌더러를 Node.js에서 격리
  nodeIntegration: false,      // 렌더러에서 Node.js 비활성화
  sandbox: true,               // Chromium 샌드박스 활성화
}
```

**내비게이션 보호:**

```typescript
mainWindow.webContents.on('will-navigate', (event, url) => {
  const allowed = isDev ? url.startsWith('http://localhost:5173') : url.startsWith('file:');
  if (!allowed) {
    event.preventDefault();
    shell.openExternal(url).catch(() => {});
  }
});
```

**IPC 격리:**

- 안전한 API 노출을 위해 `contextBridge` 사용
- 렌더러에서 Node.js에 직접 액세스 불가

### 3.4 매개변수화된 쿼리 (양호)

모든 데이터베이스 작업에서 매개변수화된 쿼리 사용:

```typescript
const stmt = db.prepare('SELECT * FROM profiles WHERE name = ?');
stmt.bind([profileName]);
```

---

## 4. 남은 권장 사항

### 4.1 종속성 업데이트 (권장)

```bash
# electron-builder 업데이트 (높은 심각도)
npm update electron-builder@26.7.0

# electron 업데이트 (중간 - ASAR 무결성 우회)
npm update electron@40.4.1

# vite 업데이트 (중간 - esbuild 취약점)
npm update vite@7.3.1
```

### 4.2 향후 개선 사항 (낮은 우선순위)

1. **키 로테이션 구현**
   - 마스터 키 로테이션 메커니즘 추가
   - 새 키로 모든 비밀번호 재암호화

2. **감사 로깅 추가**
   - 모든 데이터베이스 쿼리 로깅
   - 연결 시도 추적

3. **속도 제한**
   - 연결당 쿼리 속도 제한 구현

---

## 5. 자격 증명 백업 및 복원

### 5.1 백업 스크립트

프로젝트에는 `scripts/`에 백업 및 복원 스크립트가 포함되어 있습니다:

```bash
# 백업 생성
./scripts/backup-credentials.sh backup

# 암호화된 백업 생성
./scripts/backup-credentials.sh backup-encrypt

# 기존 백업 나열
./scripts/backup-credentials.sh list

# 백업에서 복원
./scripts/restore-credentials.sh <backup-path>
```

### 5.2 스토리지 위치

| 파일         | 위치                           | 권한 |
| ------------ | ------------------------------ | ---- |
| 마스터 키    | `~/.config/dbridge/master.key` | 0600 |
| 데이터베이스 | `~/.config/dbridge/config.db`  | 0600 |
| 백업         | `~/.dbridge-backup/`           | 0700 |

---

## 6. 보안 체크리스트

### 개발자용

- [x] 모든 데이터베이스 작업에 매개변수화된 쿼리 사용
- [x] 읽기 전에 모든 파일 경로 검증
- [x] 키 파생에 랜덤 솔트 사용
- [x] 자식 프로세스의 환경 변수 정리
- [x] Electron 보안 기능 활성화 (contextIsolation, sandbox)
- [x] 로그에서 민감한 정보 필터링
- [x] 프로덕션에서 오류 메시지 정리
- [x] 모든 IPC 매개변수 검증
- [ ] 종속성 정기적으로 업데이트

### 사용자용

- [ ] 마스터 키 백업을 안전한 위치에 저장
- [ ] 데이터베이스 연결에 강력하고 고유한 비밀번호 사용
- [ ] 원격 데이터베이스 연결에 SSL 활성화
- [ ] 애플리케이션 정기적으로 업데이트
- [ ] 연결 구성 정기적으로 검토

---

## 7. OWASP Top 10 준수

| 취약점                  | 상태         | 비고                         |
| ----------------------- | ------------ | ---------------------------- |
| A01: 접근 제어 실패     | ✅ 완화됨    | 읽기 전용 강제, IPC 검증     |
| A02: 암호화 실패        | ✅ 수정됨    | 랜덤 솔트 구현               |
| A03: 인젝션             | ✅ 완화됨    | AST 기반 SQL 검증, 입력 검증 |
| A04: 안전하지 않은 설계 | ✅ 양호      | 심층 방어                    |
| A05: 보안 구성 오류     | ✅ 양호      | 적절한 기본값                |
| A06: 취약한 구성 요소   | ⚠️ 모니터링  | 종속성 업데이트              |
| A07: 인증 실패          | ✅ 양호      | 암호화된 자격 증명           |
| A08: 데이터 무결성 실패 | ✅ 양호      | AES-GCM 인증                 |
| A09: 로깅 실패          | ✅ 수정됨    | 로그 필터링 구현             |
| A10: SSRF               | ✅ 해당 없음 | 외부 요청 없음               |

---

## 8. 연락처 및 보고

보안 문제의 경우:

1. 보안 취약점에 대해 공개 GitHub 이슈를 생성하지 마세요
2. 유지 관리자에게 직접 연락하세요
3. 공개 전에 수정을 위한 합리적인 시간을 허용하세요

---

**문서 버전:** 1.2
**최종 업데이트:** 2026-02-16
**적용된 보안 수정:** 6 (랜덤 솔트, 경로 검증, 환경 정리, 로그 필터링, 오류 정리, IPC 검증)
