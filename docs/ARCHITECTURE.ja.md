# DBridge - アーキテクチャドキュメント

[English](./ARCHITECTURE.en.md) | 日本語 | [한국어](./ARCHITECTURE.ko.md) | [简体中文](./ARCHITECTURE.md)

---

## 目次

- [プロジェクト概要](#プロジェクト概要)
- [システムアーキテクチャ](#システムアーキテクチャ)
- [コアモジュール](#コアモジュール)
- [データフロー](#データフロー)
- [セキュリティメカニズム](#セキュリティメカニズム)
- [デザインパターン](#デザインパターン)
- [パフォーマンス最適化](#パフォーマンス最適化)

---

## プロジェクト概要

DBridge は、AIアシスタント向けに設計された安全なデータベース MCP（Model Context Protocol）サーバーです。AIが読み取り専用クエリのみを実行でき、データの変更や削除ができないようにするセキュリティレイヤーを提供します。

### 技術スタック

| レイヤー               | 技術                                             |
| ---------------------- | ------------------------------------------------ |
| MCP サーバー           | Node.js + TypeScript + @modelcontextprotocol/sdk |
| データベースドライバー | mysql2/promise                                   |
| ローカルストレージ     | SQLite (sql.js)                                  |
| 暗号化                 | AES-256-GCM + scrypt                             |
| デスクトップアプリ     | Electron + React + Ant Design                    |
| 状態管理               | Zustand                                          |
| ビルドツール           | Vite + esbuild                                   |

---

## システムアーキテクチャ

```
┌─────────────────────────────────────────────────────────────────┐
│                    AIアシスタント (Claude/Kiro/Codex)            │
└─────────────────────────────────────────────────────────────────┘
                                    │
                                    │ MCP Protocol (stdio)
                                    ▼
┌─────────────────────────────────────────────────────────────────┐
│                         MCP サーバー (Node.js)                   │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │ SQL         │  │ 接続プール   │  │ 設定ローダー            │  │
│  │ バリデータ   │  │ (mysql2)    │  │ (SQLite/JSON/ENV)       │  │
│  │ (AST解析)   │  │             │  │                         │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                                    │
                                    │ MySQL Protocol
                                    ▼
┌─────────────────────────────────────────────────────────────────┐
│                         MySQL データベース                       │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                    Electron デスクトップアプリ (オプション)       │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                    レンダラープロセス (React)             │    │
│  │  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────────┐   │    │
│  │  │接続管理  │ │プロファイル│ │エクスポート│ │ SQL コーチ  │   │    │
│  │  └─────────┘ └─────────┘ └─────────┘ └─────────────┘   │    │
│  └─────────────────────────────────────────────────────────┘    │
│                              │ IPC                               │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                    メインプロセス (Electron)              │    │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │    │
│  │  │ ストレージ   │  │ MCP プロセス │  │ セキュリティ    │  │    │
│  │  │ サービス     │  │ マネージャー │  │ ユーティリティ  │  │    │
│  │  └─────────────┘  └─────────────┘  └─────────────────┘  │    │
│  └─────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
```

---

## コアモジュール

### 1. MCP サーバー (`node/src/index.ts`)

MCP サーバーは、Model Context Protocol 仕様を実装するコアコンポーネントです。

```typescript
// サーバー初期化
const server = new Server(
  { name: 'mysql-readonly', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

// ツール登録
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

#### 提供される MCP ツール

| ツール                   | 機能                           | パラメータ                                |
| ------------------------ | ------------------------------ | ----------------------------------------- |
| `mysql_list_connections` | すべての設定済み接続を一覧表示 | なし                                      |
| `mysql_list_schemas`     | データベースを一覧表示         | `connection?`                             |
| `mysql_list_tables`      | テーブルとビューを一覧表示     | `schema`, `connection?`                   |
| `mysql_describe_table`   | テーブル構造を取得             | `schema`, `table`, `connection?`          |
| `mysql_query`            | 読み取り専用クエリを実行       | `sql`, `connection?`                      |
| `mysql_query_page`       | ページネーションクエリ         | `sql`, `limit?`, `offset?`, `connection?` |
| `mysql_explain_json`     | 実行計画分析                   | `sql`, `connection?`                      |

### 2. SQL バリデータ (`node/src/sql/validator.ts`)

SQL バリデータは、読み取り専用クエリのみが実行できるように多層セキュリティチェックを実装しています。

```typescript
// 検証フロー
export function validateReadOnlySQL(sql: string): ValidationResult {
  // 1. 前処理：コメント削除、空白の正規化
  const normalized = normalizeSQL(sql);

  // 2. セミコロンチェック（複数ステートメント防止）
  if (normalized.includes(';')) {
    return { valid: false, error: 'Semicolons are not allowed' };
  }

  // 3. AST 解析検証
  const parseResult = parseSQL(normalized);
  if (parseResult.success && parseResult.ast) {
    return validateAST(parseResult, normalized);
  }

  // 4. フォールバック：キーワード検証
  return validateByKeyword(normalized);
}
```

#### 許可されるステートメントタイプ

```typescript
const ALLOWED_TYPES = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'USE']);
```

#### 禁止されるステートメントタイプ（23種類）

```typescript
const FORBIDDEN_TYPES = new Set([
  'INSERT',
  'UPDATE',
  'DELETE',
  'REPLACE', // 書き込み操作
  'ALTER',
  'DROP',
  'CREATE',
  'TRUNCATE', // DDL
  'GRANT',
  'REVOKE',
  'RENAME', // 権限
  'LOCK',
  'UNLOCK', // ロック
  'CALL',
  'PREPARE',
  'EXECUTE',
  'DEALLOCATE', // ストアドプロシージャ
  'LOAD',
  'HANDLER', // ファイル操作
  'ANALYZE',
  'OPTIMIZE',
  'REPAIR', // メンテナンス
  'SHUTDOWN',
  'KILL', // 管理
  'SET',
  'COMMIT',
  'ROLLBACK', // トランザクション
]);
```

### 3. SQL パーサー (`node/src/sql/parser.ts`)

SQL パーサーは `node-sql-parser` を使用して AST 解析を行い、LRU キャッシュ最適化を実装しています。

```typescript
// LRU キャッシュ実装
class LRUCache<K, V> {
  private cache = new Map<K, V>();
  private readonly maxSize: number;

  get(key: K): V | undefined {
    const value = this.cache.get(key);
    if (value !== undefined) {
      // 末尾に移動（最近使用）
      this.cache.delete(key);
      this.cache.set(key, value);
    }
    return value;
  }

  set(key: K, value: V): void {
    if (this.cache.size >= this.maxSize) {
      // 最も古いアイテムを削除
      const firstKey = this.cache.keys().next().value;
      this.cache.delete(firstKey);
    }
    this.cache.set(key, value);
  }
}

// SQL 解析結果をキャッシュ
const parseCache = new LRUCache<string, ParseResult>(100);
```

### 4. 設定ローダー (`node/src/config.ts`)

設定ローダーは、優先度に基づいて複数の設定ソースをサポートしています。

```typescript
// 設定優先度（高から低）
// 1. SQLite データベース (MCP_CONFIG_DB + MCP_PROFILE)
// 2. JSON ファイル (MYSQL_CONNECTIONS_FILE)
// 3. JSON 環境変数 (MYSQL_CONNECTIONS)
// 4. 個別環境変数 (MYSQL_HOST, MYSQL_USER, ...)

export async function loadConfig(): Promise<MysqlServerConfig> {
  // SQLite 設定
  if (process.env.MCP_CONFIG_DB && process.env.MCP_PROFILE) {
    return loadFromSqlite(
      process.env.MCP_CONFIG_DB,
      process.env.MCP_PROFILE,
      process.env.MCP_MASTER_KEY_FILE,
    );
  }

  // JSON ファイル設定
  if (process.env.MYSQL_CONNECTIONS_FILE) {
    return loadFromJsonFile(process.env.MYSQL_CONNECTIONS_FILE);
  }

  // 環境変数設定
  return loadFromEnv();
}
```

### 5. ストレージサービス (`node/src/storage/`)

#### 暗号化モジュール (`crypto.ts`)

```typescript
// 暗号化アルゴリズム設定
const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32; // 256 bits
const IV_LENGTH = 16; // 128 bits
const SALT_LENGTH = 16; // 128 bits
const AUTH_TAG_LENGTH = 16; // 128 bits

// 鍵導出
function deriveKey(masterKey: string, salt: Buffer): Buffer {
  return crypto.scryptSync(masterKey, salt, KEY_LENGTH);
}

// 暗号化
export function encrypt(plaintext: string, masterKey: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const key = deriveKey(masterKey, salt);
  const iv = crypto.randomBytes(IV_LENGTH);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();

  // フォーマット: salt:iv:authTag:ciphertext
  return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}
```

#### データベースモジュール (`db.ts`)

```sql
-- 接続テーブル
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

-- プロファイルテーブル
CREATE TABLE profiles (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT,
  default_connection_id TEXT,
  created_at TEXT,
  updated_at TEXT,
  FOREIGN KEY (default_connection_id) REFERENCES connections(id)
);

-- 関連テーブル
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

## データフロー

### クエリ実行フロー

```
┌─────────────┐
│ AIアシスタント│
└──────┬──────┘
       │ 1. mysql_query ツールを呼び出し
       ▼
┌─────────────────────────────────────────────────────────────┐
│                      MCP サーバー                            │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 2. SQL 検証                                          │    │
│  │    ├─ コメント削除                                   │    │
│  │    ├─ セミコロンチェック                             │    │
│  │    ├─ AST 解析                                       │    │
│  │    └─ ステートメントタイプ検証                       │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                   │
│                          ▼                                   │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 3. 接続取得                                          │    │
│  │    ├─ プールから取得                                 │    │
│  │    └─ セッションを読み取り専用に設定                 │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                   │
│                          ▼                                   │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 4. クエリ実行                                        │    │
│  │    ├─ SQL 実行                                       │    │
│  │    ├─ 結果行数制限                                   │    │
│  │    └─ 結果フォーマット                               │    │
│  └─────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
       │
       │ 5. 結果を返す
       ▼
┌─────────────┐
│ AIアシスタント│
└─────────────┘
```

---

## セキュリティメカニズム

### 4層保護アーキテクチャ

```
┌─────────────────────────────────────────────────────────────┐
│  Layer 1: データベース層                                     │
│  - 読み取り専用権限のデータベースアカウントを使用            │
│  - 最も重要な防御ライン                                      │
├─────────────────────────────────────────────────────────────┤
│  Layer 2: セッション層                                       │
│  - SET SESSION TRANSACTION READ ONLY                        │
│  - SET SESSION sql_select_limit = N                         │
├─────────────────────────────────────────────────────────────┤
│  Layer 3: クエリ層                                           │
│  - AST レベルの SQL 検証                                     │
│  - ステートメントタイプのホワイトリスト                      │
│  - 禁止句のチェック                                          │
├─────────────────────────────────────────────────────────────┤
│  Layer 4: 結果層                                             │
│  - 返却行数制限 (maxResultRows)                              │
│  - クエリタイムアウト制御 (queryTimeoutMs)                   │
└─────────────────────────────────────────────────────────────┘
```

### パスワード暗号化フロー

```
平文パスワード
    │
    ▼
┌─────────────────────────────────┐
│ 1. ランダムソルト生成 (16バイト) │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 2. scrypt 鍵導出                 │
│    key = scrypt(masterKey, salt) │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 3. ランダム IV 生成 (16バイト)   │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 4. AES-256-GCM 暗号化            │
│    cipher = AES-GCM(key, iv, data) │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 5. 出力フォーマット              │
│    salt:iv:authTag:ciphertext    │
└─────────────────────────────────┘
```

---

## デザインパターン

### 1. 二層検証パターン

SQL 検証は、セキュリティを確保するために二層検証を使用します：

```typescript
// 第1層：AST 解析検証
const parseResult = parseSQL(sql);
if (parseResult.success) {
  return validateAST(parseResult);
}

// 第2層：キーワードフォールバック検証
return validateByKeyword(sql);
```

### 2. 接続プールパターン

```typescript
const pools = new Map<string, PoolEntry>();

interface PoolEntry {
  pool: Pool;
  lastUsed: number;
  healthy: boolean;
}

// アイドル接続の自動クリーンアップ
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

### 3. 設定階層化パターン

```
SQLite データベース（最高優先度）
    ↓
JSON ファイル
    ↓
環境変数
    ↓
デフォルト値（最低優先度）
```

### 4. IPC 通信パターン

```typescript
// レンダラープロセス
const result = await window.api.connections.list();

// メインプロセス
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

## パフォーマンス最適化

| 戦略                   | 場所           | 効果                                     |
| ---------------------- | -------------- | ---------------------------------------- |
| LRU キャッシュ         | SQL パーサー   | 同じ SQL の再解析を回避                  |
| 接続プール             | MCP サーバー   | データベース接続の再利用                 |
| アイドルクリーンアップ | 接続プール     | 未使用リソースの解放                     |
| sql.js                 | ストレージ層   | 純粋な JavaScript SQLite、コンパイル不要 |
| ストリーミング stdio   | MCP プロトコル | メモリ使用量の削減                       |

---

## まとめ

DBridge は、多層セキュリティアーキテクチャとモジュラー設計を採用しています：

1. **セキュリティファースト** - 4層保護で読み取り専用アクセスを確保
2. **パフォーマンス最適化** - LRU キャッシュ、接続プール、ストリーミング
3. **拡張が容易** - モジュラー設計、明確なインターフェース
4. **クロスプラットフォーム** - macOS、Windows、Linux をサポート
5. **ユーザーフレンドリー** - CLI + GUI デュアルインターフェース
6. **標準準拠** - MCP プロトコル仕様に準拠
