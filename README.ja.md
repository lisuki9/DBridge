<div align="center">

# DBridge

**AIが安全にデータベースをクエリできるようにする**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18-brightgreen)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-blue)](https://github.com)
[![MCP](https://img.shields.io/badge/MCP-Compatible-purple)](https://modelcontextprotocol.io/)

[English](./README.en.md) | 日本語 | [한국어](./README.ko.md) | [简体中文](./README.md)

</div>

---

## 📖 概要

DBridgeは、クロスプラットフォームのデータベース MCP（Model Context Protocol）設定管理ツールです。AIアシスタント（Claude、Kiro、Codexなど）とデータベースの間にセキュリティバリアを構築し、AIが読み取り専用クエリのみを実行でき、データの変更や削除ができないようにします。

サポートするデータベース種別:

- MySQL / MariaDB
- PostgreSQL
- SQLite（MCP 側で `better-sqlite3` を利用可能な場合に使用）
- MongoDB

### なぜ必要なのか？

AIアシスタントにデータベースのクエリを手伝ってもらいたい場合、データベースの認証情報を直接渡すのは非常に危険です。DBridgeは以下を提供します：

- **4層セキュリティ保護** - データベース層から結果層までの包括的な保護
- **AST レベルの SQL 検証** - 正規表現よりも信頼性の高いセキュリティチェック
- **暗号化されたパスワード保存** - AES-256-GCM暗号化、平文パスワードは不要
- **ワンクリック設定エクスポート** - 様々なAIツールとの簡単な統合

---

## ✨ 機能

| 機能                                      | 説明                                                    |
| ----------------------------------------- | ------------------------------------------------------- |
| 🔒 **安全なパスワード保存**               | AES-256-GCM暗号化でデータベースパスワードを保存         |
| 🛡️ **AST レベルの SQL 検証**              | 構文木ベースの読み取り専用SQL検証、正規表現より安全     |
| 📁 **プロファイル管理**                   | 環境別（dev/staging/prod）にデータベース接続を整理      |
| 🚀 **マルチプラットフォームエクスポート** | Kiro、Claude Desktop、Codex用の設定をワンクリックで生成 |
| 💻 **クロスプラットフォーム対応**         | macOS、Windows、Linuxをサポート                         |
| 🖥️ **デスクトップアプリケーション**       | オプションのElectron GUIインターフェース                |
| 📊 **SQL コーチ**                         | クエリ最適化の提案と実行計画分析                        |

---

## 🚀 クイックスタート

### 前提条件

- Node.js >= 18
- MySQL / MariaDB / PostgreSQL / SQLite / MongoDB（必要に応じて）

### インストール

```bash
# プロジェクトをクローン
git clone https://github.com/lisuki9/DBridge.git
cd DBridge

# 依存関係をインストール（このリポジトリは npm workspaces を使用します。ルートで実行してください）
npm install

# Node 側をビルド（CLI + MCP Server）
npm run build:node

# （任意）Electron デスクトップアプリをビルド
npm run build:electron
```

### 基本的な使い方

```bash
cd node

# 1. データベース接続を追加
node dist/cli.js connection add \
  --name dev-mysql \
  --host 127.0.0.1 \
  --port 3306 \
  --user root \
  --password your-password \
  --database mydb

# 2. プロファイルを作成
node dist/cli.js profile add \
  --name dev \
  --description "開発環境" \
  --connections dev-mysql \
  --default dev-mysql

# 3. AIツールに設定をエクスポート
node dist/cli.js export kiro dev      # Kiro
node dist/cli.js export claude dev    # Claude Desktop
node dist/cli.js export codex dev     # Codex
```

---

## 🔧 設定方法

### 方法1：CLI（推奨）

SQLiteデータベースに設定を保存し、パスワードを暗号化：

```bash
# 接続管理
node dist/cli.js connection list              # すべての接続を一覧表示
node dist/cli.js connection add -n name ...   # 接続を追加
node dist/cli.js connection show <name>       # 接続の詳細を表示
node dist/cli.js connection remove <name>     # 接続を削除

# プロファイル管理
node dist/cli.js profile list                 # すべてのプロファイルを一覧表示
node dist/cli.js profile add -n name ...      # プロファイルを作成
node dist/cli.js profile show <name>          # プロファイルの詳細を表示
node dist/cli.js profile remove <name>        # プロファイルを削除

# 設定をエクスポート
node dist/cli.js export kiro <profile>        # Kiro設定をエクスポート
node dist/cli.js export claude <profile>      # Claude Desktop設定をエクスポート
node dist/cli.js export codex <profile>       # Codex設定をエクスポート
```

### 方法2：環境変数

```bash
# 単一接続の設定
export MYSQL_HOST=127.0.0.1
export MYSQL_PORT=3306
export MYSQL_USER=root
export MYSQL_PASSWORD=password
export MYSQL_DATABASE=testdb
```

### 方法3：JSON設定ファイル

```bash
export MYSQL_CONNECTIONS_FILE=/path/to/connections.json
```

<details>
<summary>JSON設定例を表示</summary>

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

### 設定の保存場所

| プラットフォーム | パス                                     |
| ---------------- | ---------------------------------------- |
| macOS            | `~/Library/Application Support/DBridge/` |
| Windows          | `%APPDATA%\DBridge\`                     |
| Linux            | `~/.config/dbridge/`                     |

> Electron デスクトップアプリでは「設定 -> ストレージ」で設定保存ディレクトリをカスタマイズできます。これにより `config.db` / `master.key` の読み書き、エクスポート生成先、MCP サーバー起動時に使用する `MCP_CONFIG_DB` / `MCP_MASTER_KEY_FILE` が実際に切り替わります。ディレクトリを変更する際、新しいディレクトリにファイルが無い場合は既存の `config.db` / `master.key` をコピーします（古いディレクトリは削除しません）。

---

## 🤖 AIツール統合

### Kiro

```bash
node dist/cli.js export kiro dev
# 出力をプロジェクトの .kiro/mcp.json に追加
```

### Claude Desktop

```bash
node dist/cli.js export claude dev
# 設定を以下にマージ：
# macOS: ~/Library/Application Support/Claude/claude_desktop_config.json
# Windows: %APPDATA%\Claude\claude_desktop_config.json
```

### Codex

```bash
node dist/cli.js export codex dev
# 設定を ~/.codex/config.toml にマージ
```

### MCPツール一覧

統合後、AIは以下のツールを使用できます：

| ツール                   | 機能                       |
| ------------------------ | -------------------------- |
| `mysql_list_connections` | すべての接続を一覧表示     |
| `mysql_list_schemas`     | データベースを一覧表示     |
| `mysql_list_tables`      | テーブルとビューを一覧表示 |
| `mysql_describe_table`   | テーブル構造を表示         |
| `mysql_query`            | 読み取り専用クエリを実行   |
| `mysql_query_page`       | ページネーションクエリ     |
| `mysql_explain_json`     | クエリ実行計画分析         |

> 注意:
>
> - 1つのプロファイル内で複数のデータベース種別を混在させることはできません（MCP Server はプロファイル単位で単一方言です）。
> - SQL 系（MySQL/MariaDB/PostgreSQL/SQLite）は互換性のためツール名は `mysql_*` のままですが、実際はプロファイルの種別に応じて実行されます。
> - MongoDB は `mongo_*` ツールを提供します:
>   - `mongo_list_connections` / `mongo_list_databases` / `mongo_list_collections`
>   - `mongo_find` / `mongo_aggregate`（読み取り専用、`$out`/`$merge` などはブロック）

---

## 🖥️ Electron デスクトップアプリケーション

接続と設定を管理するためのビジュアルインターフェースを提供します。

```bash
# リポジトリのルートで実行（推奨）
npm run dev:electron   # 開発モード
npm run build:electron # 本番ビルド
```

### 機能

- 接続管理 - データベース接続の追加、編集、削除、テスト
- プロファイル管理 - 環境プロファイルの作成、接続の関連付け
- 設定エクスポート - プラットフォームを選択、プレビューしてエクスポート
- MCPサービス管理 - サービスの開始/停止、リアルタイムログの表示
- SQLコーチ - クエリ最適化の提案

### 配布用ビルド

```bash
npm run dist:mac    # macOS
npm run dist:win    # Windows
npm run dist:linux  # Linux
```

---

## 🔒 セキュリティメカニズム

### 4層保護

```
┌─────────────────────────────────────────────────────────┐
│  Layer 1: データベース層 - 読み取り専用権限アカウントを使用 │
├─────────────────────────────────────────────────────────┤
│  Layer 2: セッション層 - SET SESSION TRANSACTION READ ONLY │
├─────────────────────────────────────────────────────────┤
│  Layer 3: クエリ層 - AST レベルの SQL 検証                │
├─────────────────────────────────────────────────────────┤
│  Layer 4: 結果層 - 返却行数を制限（デフォルト200行）       │
└─────────────────────────────────────────────────────────┘
```

### 許可される操作

✅ SELECT, SHOW, DESCRIBE, EXPLAIN, WITH (CTE)

### 禁止される操作

❌ INSERT, UPDATE, DELETE, REPLACE
❌ CREATE, ALTER, DROP, TRUNCATE
❌ GRANT, REVOKE
❌ LOCK, FOR UPDATE
❌ INTO OUTFILE, LOAD DATA

### パスワード暗号化

- アルゴリズム：AES-256-GCM
- 鍵導出：scrypt
- 暗号化ごとにランダムIVを使用

---

## ❓ よくある質問

<details>
<summary><b>データベース接続に失敗</b></summary>

**症状**：`Error: connect ECONNREFUSED` または `Access denied`

**解決策**：

1. データベースサービスが実行中か確認
2. ホスト、ポート、ユーザー名、パスワードが正しいか確認
3. ファイアウォールが接続を許可しているか確認
4. ユーザーにリモート接続権限があるか確認：
   ```sql
   GRANT SELECT ON database.* TO 'user'@'%';
   FLUSH PRIVILEGES;
   ```

</details>

<details>
<summary><b>SQLクエリが拒否された</b></summary>

**症状**：`Query rejected: Only read-only queries are allowed`

**解決策**：

- これはセキュリティメカニズムが正常に動作している証拠です
- SELECT、SHOW、DESCRIBE、EXPLAIN、WITH文のみが許可されています
- 書き込み操作はサポートされていません

</details>

<details>
<summary><b>MCPサーバーの起動に失敗</b></summary>

**解決策**：

1. Node.jsバージョン >= 18 を確認
2. 設定ファイルのパスが正しいか確認
3. 手動で起動をテスト：
   ```bash
   cd node && node dist/index.js
   ```

</details>

<details>
<summary><b>パスワードの復号に失敗</b></summary>

**解決策**：

1. データベースファイルが破損している可能性があります。接続を再追加してみてください
2. データディレクトリの権限を確認
3. 問題が続く場合は、データディレクトリを削除して再設定

</details>

<details>
<summary><b>クエリ結果が切り捨てられた</b></summary>

**解決策**：

- これはセキュリティ制限です。デフォルトの最大値は200行です
- ページネーションクエリには `mysql_query_page` ツールを使用
- 環境変数で調整可能：`MYSQL_MAX_RESULT_ROWS=500`

</details>

<details>
<summary><b>Windowsでbetter-sqlite3のインストールに失敗</b></summary>

**解決策**：

1. Visual Studio Build Toolsをインストール
2. または：`npm install -g windows-build-tools`
3. 依存関係を再インストール

</details>

---

## 📁 プロジェクト構造

```
dbridge/
├── node/                    # Node.js MCPサーバー
│   ├── src/
│   │   ├── index.ts        # MCPサーバーエントリ
│   │   ├── cli.ts          # CLIツール
│   │   ├── sql/            # SQL検証モジュール
│   │   └── storage/        # ストレージモジュール
│   └── tests/              # ユニットテスト
├── electron/               # Electronデスクトップアプリ
│   ├── src/
│   │   ├── main/          # メインプロセス
│   │   ├── preload/       # プリロードスクリプト
│   │   └── renderer/      # レンダラープロセス (React)
│   └── dist/              # ビルド出力
└── docs/                   # ドキュメント
```

---

## 🧪 開発スクリプト

以下はリポジトリのルートで実行します：

```bash
npm run typecheck   # TypeScript の厳格な型チェック（node + electron）
npm run lint        # ESLint
npm run format      # Prettier フォーマット
npm test            # Node 側のユニットテスト
npm run build       # node + electron をビルド
```

---

## 🔧 環境変数

| 変数                    | 説明                     | デフォルト             |
| ----------------------- | ------------------------ | ---------------------- |
| `MCP_CONFIG_DB`         | SQLiteデータベースパス   | システムデフォルトパス |
| `MCP_PROFILE`           | プロファイル名           | -                      |
| `MCP_MASTER_KEY_FILE`   | マスターキーファイルパス | システムデフォルトパス |
| `MYSQL_HOST`            | MySQLホスト              | `127.0.0.1`            |
| `MYSQL_PORT`            | MySQLポート              | `3306`                 |
| `MYSQL_USER`            | MySQLユーザー名          | -                      |
| `MYSQL_PASSWORD`        | MySQLパスワード          | -                      |
| `MYSQL_DATABASE`        | デフォルトデータベース   | -                      |
| `MYSQL_MAX_RESULT_ROWS` | 最大返却行数             | `200`                  |

---

## 🤝 コントリビューション

IssueとPull Requestを歓迎します！

---

## 📄 ライセンス

[MIT License](LICENSE)

---

<div align="center">

**このプロジェクトが役に立ったら、⭐ Starをお願いします！**

</div>
