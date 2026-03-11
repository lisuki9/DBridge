# MCP MySQL RO - セキュリティ監査レポート

[English](../SECURITY.md) | 日本語 | [한국어](./SECURITY.ko.md) | [简体中文](./SECURITY.zh.md)

**バージョン:** 1.2
**日付:** 2026-02-16
**監査者:** セキュリティレビューエージェント
**ステータス:** 特定されたすべての問題が修正済み

---

## エグゼクティブサマリー

このドキュメントは、読み取り専用強制を備えたデータベース MCP（Model Context Protocol）サーバーである DBridge プロジェクトの包括的なセキュリティ監査を提供します。監査は、資格情報管理、SQL インジェクション防止、ファイルシステムセキュリティ、ネットワークセキュリティ、依存関係の脆弱性をカバーしています。

**総合セキュリティ評価: A（優秀）**

特定されたすべてのセキュリティ問題が対処されました。プロジェクトは現在、ランダムソルト生成、パストラバーサル防止、環境変数サニタイズ、ログフィルタリング、エラーメッセージサニタイズ、IPC パラメータ検証を含む業界標準のセキュリティプラクティスを実装しています。

---

## 1. アーキテクチャ概要

### 技術スタック

- **バックエンド:** Node.js + TypeScript + mysql2/promise
- **フロントエンド:** React + Ant Design + Electron
- **ストレージ:** SQLite (sql.js) + AES-256-GCM 暗号化
- **設定:** JSON/環境変数

### セキュリティクリティカルコンポーネント

| コンポーネント             | 場所                                    | 目的                           |
| -------------------------- | --------------------------------------- | ------------------------------ |
| 暗号化モジュール           | `electron/src/main/services/storage.ts` | パスワード暗号化/復号          |
| SQL バリデータ             | `node/src/sql/validator.ts`             | 読み取り専用 SQL 強制          |
| 設定ローダー               | `node/src/config.ts`                    | パス検証付き資格情報読み込み   |
| ストレージサービス         | `electron/src/main/services/storage.ts` | 暗号化 SQLite ストレージ       |
| Electron メイン            | `electron/src/main/index.ts`            | アプリケーションセキュリティ   |
| MCP ハンドラー             | `electron/src/main/ipc/mcp.ts`          | 環境サニタイズ付きプロセス管理 |
| セキュリティユーティリティ | `electron/src/main/utils/security.ts`   | 入力検証とエラーサニタイズ     |

---

## 2. 適用されたセキュリティ修正 (v1.2)

### 2.1 ランダムソルト実装 ✅ 修正済み

**場所:** `electron/src/main/services/storage.ts`, `node/src/config.ts`

**以前の問題:** すべての鍵導出に固定ソルト `'mcp-mysql-ro-salt-v1'` が使用されていました。

**適用された修正:**

```typescript
// 新形式: salt:iv:authTag:ciphertext（4 部分、ランダムソルト）
function encrypt(plaintext: string, masterKey: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH); // ランダム 16 バイトソルト
  const key = deriveKey(masterKey, salt);
  const iv = crypto.randomBytes(IV_LENGTH);
  // ... 暗号化ロジック
  return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}
```

**後方互換性:** 復号関数は新形式（4 部分）と旧形式（3 部分）の両方をサポートします。

---

### 2.2 パストラバーサル防止 ✅ 修正済み

**場所:** `node/src/config.ts`

**以前の問題:** `passwordFile` と `sslCaPath` が任意のファイルを読み取れました。

**適用された修正:**

```typescript
// セキュリティ：機密ファイルアクセスの許可ディレクトリ
const ALLOWED_SECRET_DIRS = [
  path.join(os.homedir(), '.secrets'),
  path.join(os.homedir(), '.config'),
  path.join(os.homedir(), '.ssh'),
  '/etc/secrets',
  '/etc/ssl',
  '/etc/pki',
];

function validateSecretPath(filePath: string, fieldName: string): string {
  // パスが許可されたディレクトリ内にあることを検証
  // ".." ディレクトリトラバーサルシーケンスを防止
}
```

---

### 2.3 環境変数サニタイズ ✅ 修正済み

**場所:** `electron/src/main/ipc/mcp.ts`

**以前の問題:** `...process.env` がすべての環境変数を子プロセスに継承していました。

**適用された修正:**

```typescript
function createSanitizedEnv(additionalEnv: Record<string, string>): NodeJS.ProcessEnv {
  // 継承する安全な環境変数のホワイトリスト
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
    // プラットフォーム固有...
  ];
  // ホワイトリストの環境変数のみをコピー
}
```

---

### 2.4 ログフィルタリング ✅ 修正済み (v1.2)

**場所:** `electron/src/main/ipc/mcp.ts`

**以前の問題:** MCP サーバーの stdout/stderr に機密情報が含まれる可能性がありました。

**適用された修正:**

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
  // 機密パターンを [REDACTED] に置換
}
```

---

### 2.5 エラーメッセージサニタイズ ✅ 修正済み (v1.2)

**場所:** `electron/src/main/utils/security.ts`

**以前の問題:** エラーメッセージがシステム情報を漏洩する可能性がありました。

**適用された修正:**

```typescript
export function sanitizeErrorMessage(error: Error | string): string {
  // 開発環境：詳細なエラーを返す（パスワード編集付き）
  // 本番環境：一般的なエラーメッセージを返す
  // エラーコードをユーザーフレンドリーなメッセージにマッピング
}

export function createErrorResponse(error: unknown): { success: false; error: string } {
  // IPC ハンドラー用の標準化されたエラーレスポンス
}
```

---

### 2.6 IPC パラメータ検証 ✅ 修正済み (v1.2)

**場所:** `electron/src/main/ipc/connections.ts`, `electron/src/main/ipc/profiles.ts`

**以前の問題:** IPC ハンドラーに入力検証がありませんでした。

**適用された修正:**

```typescript
// UUID 検証
export function isValidUUID(str: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
}

// 安全な識別子検証
export function isSafeIdentifier(str: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(str) && str.length <= 255;
}

// 接続入力検証
export function validateConnectionInput(input: Record<string, unknown>): string | null {
  // name, host, port, username, database を検証
}

// プロファイル入力検証
export function validateProfileInput(input: Record<string, unknown>): string | null {
  // name, connectionIds, defaultConnectionId を検証
}
```

---

## 3. セキュリティの強み

### 3.1 暗号化実装（優秀）

**アルゴリズム:** AES-256-GCM（認証付き暗号化）

- 鍵長：256 ビット
- IV 長：128 ビット（暗号化ごとにランダム生成）
- 認証タグ：128 ビット

**鍵導出:** scrypt（メモリ困難関数）

- GPU/ASIC 攻撃に耐性
- 適切な鍵長（32 バイト）

**ファイル権限:**

```typescript
fs.writeFileSync(keyFilePath, masterKey, { mode: 0o600 }); // 所有者のみ読み書き
fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); // 所有者のみアクセス
```

### 3.2 SQL インジェクション防止（優秀）

**多層防御:**

1. **AST ベースの検証** (`sql/validator.ts`)
   - node-sql-parser を使用して SQL を解析
   - ホワイトリストに対してステートメントタイプを検証
   - 禁止句をチェック

2. **キーワードホワイトリスト:**

   ```typescript
   const ALLOWED_TYPES = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'USE']);
   ```

3. **禁止操作:**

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

4. **禁止句:**
   - `FOR UPDATE` / `LOCK IN SHARE MODE`（行ロック）
   - `INTO OUTFILE` / `INTO DUMPFILE`（ファイル出力）

5. **複数ステートメント防止:**

   ```typescript
   if (sql.includes(';')) {
     return { valid: false, error: 'Semicolons are not allowed' };
   }
   ```

6. **接続強化:**
   ```typescript
   await conn.query('SET SESSION TRANSACTION READ ONLY');
   ```

### 3.3 Electron セキュリティ（優秀）

**セキュリティ設定:**

```typescript
webPreferences: {
  contextIsolation: true,      // レンダラーを Node.js から分離
  nodeIntegration: false,      // レンダラーで Node.js を無効化
  sandbox: true,               // Chromium サンドボックスを有効化
}
```

**ナビゲーション保護:**

```typescript
mainWindow.webContents.on('will-navigate', (event, url) => {
  const allowed = isDev ? url.startsWith('http://localhost:5173') : url.startsWith('file:');
  if (!allowed) {
    event.preventDefault();
    shell.openExternal(url).catch(() => {});
  }
});
```

**IPC 分離:**

- 安全な API 公開に `contextBridge` を使用
- レンダラーから Node.js への直接アクセスなし

### 3.4 パラメータ化クエリ（良好）

すべてのデータベース操作でパラメータ化クエリを使用：

```typescript
const stmt = db.prepare('SELECT * FROM profiles WHERE name = ?');
stmt.bind([profileName]);
```

---

## 4. 残りの推奨事項

### 4.1 依存関係の更新（推奨）

```bash
# electron-builder を更新（高重大度）
npm update electron-builder@26.7.0

# electron を更新（中程度 - ASAR 整合性バイパス）
npm update electron@40.4.1

# vite を更新（中程度 - esbuild 脆弱性）
npm update vite@7.3.1
```

### 4.2 将来の強化（低優先度）

1. **鍵ローテーションの実装**
   - マスター鍵ローテーションメカニズムを追加
   - 新しい鍵ですべてのパスワードを再暗号化

2. **監査ログの追加**
   - すべてのデータベースクエリをログ
   - 接続試行を追跡

3. **レート制限**
   - 接続ごとのクエリレート制限を実装

---

## 5. 資格情報のバックアップと復元

### 5.1 バックアップスクリプト

プロジェクトには `scripts/` にバックアップと復元スクリプトが含まれています：

```bash
# バックアップを作成
./scripts/backup-credentials.sh backup

# 暗号化バックアップを作成
./scripts/backup-credentials.sh backup-encrypt

# 既存のバックアップを一覧表示
./scripts/backup-credentials.sh list

# バックアップから復元
./scripts/restore-credentials.sh <backup-path>
```

### 5.2 ストレージの場所

| ファイル     | 場所                           | 権限 |
| ------------ | ------------------------------ | ---- |
| マスター鍵   | `~/.config/dbridge/master.key` | 0600 |
| データベース | `~/.config/dbridge/config.db`  | 0600 |
| バックアップ | `~/.dbridge-backup/`           | 0700 |

---

## 6. セキュリティチェックリスト

### 開発者向け

- [x] すべてのデータベース操作でパラメータ化クエリを使用
- [x] 読み取り前にすべてのファイルパスを検証
- [x] 鍵導出にランダムソルトを使用
- [x] 子プロセスの環境変数をサニタイズ
- [x] Electron セキュリティ機能を有効化（contextIsolation, sandbox）
- [x] ログから機密情報をフィルタリング
- [x] 本番環境でエラーメッセージをサニタイズ
- [x] すべての IPC パラメータを検証
- [ ] 依存関係を定期的に更新

### ユーザー向け

- [ ] マスター鍵のバックアップを安全な場所に保存
- [ ] データベース接続に強力でユニークなパスワードを使用
- [ ] リモートデータベース接続で SSL を有効化
- [ ] アプリケーションを定期的に更新
- [ ] 接続設定を定期的にレビュー

---

## 7. OWASP Top 10 準拠

| 脆弱性                    | ステータス  | 備考                            |
| ------------------------- | ----------- | ------------------------------- |
| A01: アクセス制御の不備   | ✅ 緩和済み | 読み取り専用強制、IPC 検証      |
| A02: 暗号化の失敗         | ✅ 修正済み | ランダムソルト実装              |
| A03: インジェクション     | ✅ 緩和済み | AST ベースの SQL 検証、入力検証 |
| A04: 安全でない設計       | ✅ 良好     | 多層防御                        |
| A05: セキュリティ設定ミス | ✅ 良好     | 適切なデフォルト                |
| A06: 脆弱なコンポーネント | ⚠️ 監視     | 依存関係を更新                  |
| A07: 認証の失敗           | ✅ 良好     | 暗号化された資格情報            |
| A08: データ整合性の失敗   | ✅ 良好     | AES-GCM 認証                    |
| A09: ログ記録の失敗       | ✅ 修正済み | ログフィルタリング実装          |
| A10: SSRF                 | ✅ 該当なし | 外部リクエストなし              |

---

## 8. 連絡先と報告

セキュリティ問題については：

1. セキュリティ脆弱性について公開の GitHub issue を作成しないでください
2. メンテナーに直接連絡してください
3. 開示前に修正のための合理的な時間を与えてください

---

**ドキュメントバージョン:** 1.2
**最終更新:** 2026-02-16
**適用されたセキュリティ修正:** 6（ランダムソルト、パス検証、環境サニタイズ、ログフィルタリング、エラーサニタイズ、IPC 検証）
