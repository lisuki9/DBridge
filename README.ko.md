<div align="center">

# DBridge

**AI가 안전하게 데이터베이스를 쿼리할 수 있도록**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18-brightgreen)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-blue)](https://github.com)
[![MCP](https://img.shields.io/badge/MCP-Compatible-purple)](https://modelcontextprotocol.io/)

[English](./README.en.md) | [日本語](./README.ja.md) | 한국어 | [简体中文](./README.md)

</div>

---

## 📖 소개

DBridge는 크로스 플랫폼 데이터베이스 MCP(Model Context Protocol) 구성 관리 도구입니다. AI 어시스턴트(Claude, Kiro, Codex 등)와 데이터베이스 사이에 보안 장벽을 구축하여 AI가 읽기 전용 쿼리만 실행할 수 있고 데이터를 수정하거나 삭제할 수 없도록 합니다.

지원하는 데이터베이스 유형:

- MySQL / MariaDB
- PostgreSQL
- SQLite (가능한 경우 MCP 측에서 `better-sqlite3` 사용)
- MongoDB

### 왜 필요한가요?

AI 어시스턴트가 데이터베이스 쿼리를 도와주길 원할 때, 데이터베이스 자격 증명을 직접 제공하는 것은 매우 위험합니다. DBridge는 다음을 제공합니다:

- **4계층 보안 보호** - 데이터베이스 계층부터 결과 계층까지 포괄적인 보호
- **AST 수준 SQL 검증** - 정규 표현식보다 더 신뢰할 수 있는 보안 검사
- **암호화된 비밀번호 저장** - AES-256-GCM 암호화, 더 이상 평문 비밀번호 없음
- **원클릭 구성 내보내기** - 다양한 AI 도구와 쉬운 통합

---

## ✨ 기능

| 기능                         | 설명                                                 |
| ---------------------------- | ---------------------------------------------------- |
| 🔒 **안전한 비밀번호 저장**  | AES-256-GCM 암호화로 데이터베이스 비밀번호 저장      |
| 🛡️ **AST 수준 SQL 검증**     | 구문 트리 기반 읽기 전용 SQL 검증, 정규식보다 안전   |
| 📁 **프로필 관리**           | 환경별(dev/staging/prod)로 데이터베이스 연결 구성    |
| 🚀 **멀티 플랫폼 내보내기**  | Kiro, Claude Desktop, Codex용 구성을 원클릭으로 생성 |
| 💻 **크로스 플랫폼 지원**    | macOS, Windows, Linux 지원                           |
| 🖥️ **데스크톱 애플리케이션** | 선택적 Electron GUI 인터페이스                       |
| 📊 **SQL 코치**              | 쿼리 최적화 제안 및 실행 계획 분석                   |

---

## 🚀 빠른 시작

### 사전 요구 사항

- Node.js >= 18
- MySQL / MariaDB / PostgreSQL / SQLite / MongoDB (필요 시)

### 설치

```bash
# 프로젝트 클론
git clone https://github.com/lisuki9/DBridge.git
cd DBridge

# 의존성 설치 (이 저장소는 npm workspaces 를 사용하므로, 루트에서 실행하는 것을 권장합니다)
npm install

# Node 측 빌드 (CLI + MCP Server)
npm run build:node

# (선택) Electron 데스크톱 앱 빌드
npm run build:electron
```

### 기본 사용법

```bash
cd node

# 1. 데이터베이스 연결 추가
node dist/cli.js connection add \
  --name dev-mysql \
  --host 127.0.0.1 \
  --port 3306 \
  --user root \
  --password your-password \
  --database mydb

# 2. 프로필 생성
node dist/cli.js profile add \
  --name dev \
  --description "개발 환경" \
  --connections dev-mysql \
  --default dev-mysql

# 3. AI 도구로 구성 내보내기
node dist/cli.js export kiro dev      # Kiro
node dist/cli.js export claude dev    # Claude Desktop
node dist/cli.js export codex dev     # Codex
```

---

## 🔧 구성 방법

### 방법 1: CLI (권장)

SQLite 데이터베이스에 구성을 저장하고 비밀번호를 암호화:

```bash
# 연결 관리
node dist/cli.js connection list              # 모든 연결 나열
node dist/cli.js connection add -n name ...   # 연결 추가
node dist/cli.js connection show <name>       # 연결 세부 정보 표시
node dist/cli.js connection remove <name>     # 연결 제거

# 프로필 관리
node dist/cli.js profile list                 # 모든 프로필 나열
node dist/cli.js profile add -n name ...      # 프로필 생성
node dist/cli.js profile show <name>          # 프로필 세부 정보 표시
node dist/cli.js profile remove <name>        # 프로필 제거

# 구성 내보내기
node dist/cli.js export kiro <profile>        # Kiro 구성 내보내기
node dist/cli.js export claude <profile>      # Claude Desktop 구성 내보내기
node dist/cli.js export codex <profile>       # Codex 구성 내보내기
```

### 방법 2: 환경 변수

```bash
# 단일 연결 구성
export MYSQL_HOST=127.0.0.1
export MYSQL_PORT=3306
export MYSQL_USER=root
export MYSQL_PASSWORD=password
export MYSQL_DATABASE=testdb
```

### 방법 3: JSON 구성 파일

```bash
export MYSQL_CONNECTIONS_FILE=/path/to/connections.json
```

<details>
<summary>JSON 구성 예제 보기</summary>

```json
{
  "connections": {
    "dev-mysql": {
      "host": "127.0.0.1",
      "port": 3306,
      "user": "readonly_user",
      "password": "password",
      "database": "mydb"
    }
  },
  "default": "dev-mysql"
}
```

</details>

### 구성 저장 위치

| 플랫폼  | 경로                                     |
| ------- | ---------------------------------------- |
| macOS   | `~/Library/Application Support/DBridge/` |
| Windows | `%APPDATA%\DBridge\`                     |
| Linux   | `~/.config/dbridge/`                     |

> Electron 데스크톱 앱에서는 "설정 -> 저장소"에서 구성 저장 디렉터리를 사용자 지정할 수 있습니다. 이 설정은 `config.db` / `master.key` 읽기/쓰기, 내보내기 파일 경로, MCP 서버 시작 시 사용되는 `MCP_CONFIG_DB` / `MCP_MASTER_KEY_FILE` 값에 실제로 적용됩니다. 디렉터리를 변경할 때 새 디렉터리에 파일이 없다면 기존 `config.db` / `master.key` 를 복사합니다(기존 디렉터리는 삭제하지 않습니다).

---

## 🤖 AI 도구 통합

### Kiro

```bash
node dist/cli.js export kiro dev
# 출력을 프로젝트의 .kiro/mcp.json에 추가
```

### Claude Desktop

```bash
node dist/cli.js export claude dev
# 구성을 다음에 병합:
# macOS: ~/Library/Application Support/Claude/claude_desktop_config.json
# Windows: %APPDATA%\Claude\claude_desktop_config.json
```

### Codex

```bash
node dist/cli.js export codex dev
# 구성을 ~/.codex/config.toml에 병합
```

### MCP 도구 목록

통합 후 AI는 다음 도구를 사용할 수 있습니다:

| 도구                     | 기능                |
| ------------------------ | ------------------- |
| `mysql_list_connections` | 모든 연결 나열      |
| `mysql_list_schemas`     | 데이터베이스 나열   |
| `mysql_list_tables`      | 테이블 및 뷰 나열   |
| `mysql_describe_table`   | 테이블 구조 표시    |
| `mysql_query`            | 읽기 전용 쿼리 실행 |
| `mysql_query_page`       | 페이지네이션 쿼리   |
| `mysql_explain_json`     | 쿼리 실행 계획 분석 |

> 참고:
>
> - 하나의 프로필(profile) 안에서는 서로 다른 DB 유형을 섞을 수 없습니다(프로필 단위로 MCP 서버는 단일 방언).
> - SQL 계열(MySQL/MariaDB/PostgreSQL/SQLite)은 호환성을 위해 도구 이름이 `mysql_*`로 유지되지만, 실제 실행은 프로필의 DB 유형에 따라 달라집니다.
> - MongoDB는 별도의 `mongo_*` 도구를 제공합니다:
>   - `mongo_list_connections` / `mongo_list_databases` / `mongo_list_collections`
>   - `mongo_find` / `mongo_aggregate` (읽기 전용, `$out`/`$merge` 등 차단)

---

## 🖥️ Electron 데스크톱 애플리케이션

연결 및 구성을 관리하기 위한 시각적 인터페이스를 제공합니다.

```bash
# 저장소 루트에서 실행 (권장)
npm run dev:electron   # 개발 모드
npm run build:electron # 프로덕션 빌드
```

### 기능

- 연결 관리 - 데이터베이스 연결 추가, 편집, 삭제, 테스트
- 프로필 관리 - 환경 프로필 생성, 연결 연결
- 구성 내보내기 - 플랫폼 선택, 미리보기 및 내보내기
- MCP 서비스 관리 - 서비스 시작/중지, 실시간 로그 보기
- SQL 코치 - 쿼리 최적화 제안

### 배포용 빌드

```bash
npm run dist:mac    # macOS
npm run dist:win    # Windows
npm run dist:linux  # Linux
```

---

## 🔒 보안 메커니즘

### 4계층 보호

```
┌─────────────────────────────────────────────────────────┐
│  Layer 1: 데이터베이스 - 읽기 전용 권한 계정 사용          │
├─────────────────────────────────────────────────────────┤
│  Layer 2: 세션 - SET SESSION TRANSACTION READ ONLY      │
├─────────────────────────────────────────────────────────┤
│  Layer 3: 쿼리 - AST 수준 SQL 검증                       │
├─────────────────────────────────────────────────────────┤
│  Layer 4: 결과 - 반환 행 수 제한 (기본값 200)             │
└─────────────────────────────────────────────────────────┘
```

### 허용되는 작업

✅ SELECT, SHOW, DESCRIBE, EXPLAIN, WITH (CTE)

### 금지되는 작업

❌ INSERT, UPDATE, DELETE, REPLACE
❌ CREATE, ALTER, DROP, TRUNCATE
❌ GRANT, REVOKE
❌ LOCK, FOR UPDATE
❌ INTO OUTFILE, LOAD DATA

### 비밀번호 암호화

- 알고리즘: AES-256-GCM
- 키 파생: scrypt
- 암호화마다 랜덤 IV 사용

---

## ❓ 자주 묻는 질문

<details>
<summary><b>데이터베이스 연결 실패</b></summary>

**증상**: `Error: connect ECONNREFUSED` 또는 `Access denied`

**해결책**:

1. 데이터베이스 서비스가 실행 중인지 확인
2. 호스트, 포트, 사용자 이름, 비밀번호가 올바른지 확인
3. 방화벽이 연결을 허용하는지 확인
4. 사용자에게 원격 연결 권한이 있는지 확인:
   ```sql
   GRANT SELECT ON database.* TO 'user'@'%';
   FLUSH PRIVILEGES;
   ```

</details>

<details>
<summary><b>SQL 쿼리 거부됨</b></summary>

**증상**: `Query rejected: Only read-only queries are allowed`

**해결책**:

- 이것은 보안 메커니즘이 정상적으로 작동하는 것입니다
- SELECT, SHOW, DESCRIBE, EXPLAIN, WITH 문만 허용됩니다
- 쓰기 작업은 지원되지 않습니다

</details>

<details>
<summary><b>MCP 서버 시작 실패</b></summary>

**해결책**:

1. Node.js 버전 >= 18 확인
2. 구성 파일 경로가 올바른지 확인
3. 수동으로 시작 테스트:
   ```bash
   cd node && node dist/index.js
   ```

</details>

<details>
<summary><b>비밀번호 복호화 실패</b></summary>

**해결책**:

1. 데이터베이스 파일이 손상되었을 수 있습니다. 연결을 다시 추가해 보세요
2. 데이터 디렉토리 권한 확인
3. 문제가 지속되면 데이터 디렉토리를 삭제하고 재구성

</details>

<details>
<summary><b>쿼리 결과가 잘림</b></summary>

**해결책**:

- 이것은 보안 제한입니다. 기본 최대값은 200행입니다
- 페이지네이션 쿼리에는 `mysql_query_page` 도구 사용
- 환경 변수로 조정 가능: `MYSQL_MAX_RESULT_ROWS=500`

</details>

<details>
<summary><b>Windows에서 better-sqlite3 설치 실패</b></summary>

**해결책**:

1. Visual Studio Build Tools 설치
2. 또는: `npm install -g windows-build-tools`
3. 의존성 재설치

</details>

---

## 📁 프로젝트 구조

```
dbridge/
├── node/                    # Node.js MCP 서버
│   ├── src/
│   │   ├── index.ts        # MCP 서버 진입점
│   │   ├── cli.ts          # CLI 도구
│   │   ├── sql/            # SQL 검증 모듈
│   │   └── storage/        # 스토리지 모듈
│   └── tests/              # 단위 테스트
├── electron/               # Electron 데스크톱 앱
│   ├── src/
│   │   ├── main/          # 메인 프로세스
│   │   ├── preload/       # 프리로드 스크립트
│   │   └── renderer/      # 렌더러 프로세스 (React)
│   └── dist/              # 빌드 출력
└── docs/                   # 문서
```

---

## 🧪 개발 스크립트

아래 명령은 저장소 루트에서 실행합니다:

```bash
npm run typecheck   # TypeScript 엄격 타입 체크 (node + electron)
npm run lint        # ESLint
npm run format      # Prettier 포맷팅
npm test            # Node 단위 테스트
npm run build       # node + electron 빌드
```

---

## 🔧 환경 변수

| 변수                    | 설명                     | 기본값           |
| ----------------------- | ------------------------ | ---------------- |
| `MCP_CONFIG_DB`         | SQLite 데이터베이스 경로 | 시스템 기본 경로 |
| `MCP_PROFILE`           | 프로필 이름              | -                |
| `MCP_MASTER_KEY_FILE`   | 마스터 키 파일 경로      | 시스템 기본 경로 |
| `MYSQL_HOST`            | MySQL 호스트             | `127.0.0.1`      |
| `MYSQL_PORT`            | MySQL 포트               | `3306`           |
| `MYSQL_USER`            | MySQL 사용자 이름        | -                |
| `MYSQL_PASSWORD`        | MySQL 비밀번호           | -                |
| `MYSQL_DATABASE`        | 기본 데이터베이스        | -                |
| `MYSQL_MAX_RESULT_ROWS` | 최대 반환 행 수          | `200`            |

---

## 🤝 기여

Issue와 Pull Request를 환영합니다!

---

## 📄 라이선스

[MIT License](LICENSE)

---

<div align="center">

**이 프로젝트가 도움이 되셨다면 ⭐ Star를 눌러주세요!**

</div>
