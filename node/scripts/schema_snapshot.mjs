#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  StdioClientTransport,
  getDefaultEnvironment,
} from '@modelcontextprotocol/sdk/client/stdio.js';

function die(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function sqlStringLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

async function main() {
  const argv = process.argv.slice(2);
  const serverName = argv[0] ?? 'mysql-ro-node';

  const kiroMcpPaths = [
    path.join(process.env.HOME ?? '', '.kiro', 'settings', 'mcp.json'),
    path.join(process.env.HOME ?? '', 'Library', 'Application Support', 'Kiro', 'User', 'mcp.json'),
  ].filter(Boolean);

  const kiroMcpPath = kiroMcpPaths.find((p) => fs.existsSync(p));
  if (!kiroMcpPath) {
    die(`Cannot find Kiro MCP config. Tried:\n- ${kiroMcpPaths.join('\n- ')}`);
  }

  const config = readJsonFile(kiroMcpPath);

  const mcpServers =
    (config &&
    typeof config === 'object' &&
    config.mcpServers &&
    typeof config.mcpServers === 'object'
      ? config.mcpServers
      : null) ??
    (config && typeof config === 'object' && config.servers && typeof config.servers === 'object'
      ? config.servers
      : null);

  if (!mcpServers) {
    die(`Unrecognized MCP config shape in ${kiroMcpPath} (expected mcpServers or servers).`);
  }

  const def = mcpServers[serverName];
  if (!def) {
    die(
      `Server "${serverName}" not found in ${kiroMcpPath}. Available: ${Object.keys(mcpServers).join(', ')}`,
    );
  }

  const command = def.command;
  const args = Array.isArray(def.args) ? def.args : [];
  const envFromConfig = def.env && typeof def.env === 'object' ? def.env : {};
  const env = { ...getDefaultEnvironment(), ...envFromConfig };

  const database = env.MYSQL_DATABASE || 'oms';
  const schema = database;

  const transport = new StdioClientTransport({
    command,
    args,
    env,
    stderr: 'pipe',
  });

  if (transport.stderr) {
    transport.stderr.on('data', (d) => {
      const s = d.toString();
      if (s.trim()) process.stderr.write(`[${serverName} stderr] ${s}`);
    });
  }

  const client = new Client({ name: 'schema-snapshot', version: '0.0.0' }, { capabilities: {} });
  await client.connect(transport);

  async function callTool(name, argsObj) {
    const res = await client.callTool({ name, arguments: argsObj });
    const text = res.content?.[0]?.text;
    if (!text) return null;
    return JSON.parse(text);
  }

  async function pagedQuery(baseSql, pageSize = 200) {
    const out = [];
    let offset = 0;
    for (;;) {
      const sql = `${baseSql} LIMIT ${pageSize} OFFSET ${offset}`;
      const result = await callTool('mysql_query', { sql });
      if (result?.error) throw new Error(result.message ?? 'mysql_query failed');
      const rows = Array.isArray(result?.rows) ? result.rows : [];
      out.push(...rows);
      if (rows.length < pageSize) break;
      offset += pageSize;
    }
    return out;
  }

  const schemaLit = sqlStringLiteral(schema);

  const tables = await pagedQuery(
    `SELECT\n  table_name AS name,\n  table_type AS type,\n  engine,\n  table_comment AS comment,\n  table_rows AS approxRows,\n  data_length AS dataBytes,\n  index_length AS indexBytes,\n  create_time AS createTime,\n  update_time AS updateTime\nFROM information_schema.tables\nWHERE table_schema = ${schemaLit}\nORDER BY table_name`,
  );

  const columns = await pagedQuery(
    `SELECT\n  table_name AS tableName,\n  ordinal_position AS position,\n  column_name AS name,\n  data_type AS dataType,\n  column_type AS columnType,\n  is_nullable AS nullable,\n  column_key AS columnKey,\n  column_default AS defaultValue,\n  extra,\n  column_comment AS comment\nFROM information_schema.columns\nWHERE table_schema = ${schemaLit}\nORDER BY table_name, ordinal_position`,
  );

  const indexes = await pagedQuery(
    `SELECT\n  table_name AS tableName,\n  index_name AS indexName,\n  non_unique AS nonUnique,\n  seq_in_index AS seqInIndex,\n  column_name AS columnName,\n  index_type AS indexType,\n  index_comment AS indexComment\nFROM information_schema.statistics\nWHERE table_schema = ${schemaLit}\nORDER BY table_name, index_name, seq_in_index`,
  );

  const columnsByTable = new Map();
  for (const c of columns) {
    const key = String(c.tableName ?? '');
    if (!columnsByTable.has(key)) columnsByTable.set(key, []);
    columnsByTable.get(key).push(c);
  }

  const indexesByTable = new Map();
  for (const i of indexes) {
    const key = String(i.tableName ?? '');
    if (!indexesByTable.has(key)) indexesByTable.set(key, []);
    indexesByTable.get(key).push(i);
  }

  const snapshotTables = tables.map((t) => {
    const name = String(t.name ?? '');
    return {
      ...t,
      columns: columnsByTable.get(name) ?? [],
      indexes: indexesByTable.get(name) ?? [],
    };
  });

  const thisFileDir = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(thisFileDir, '..', '..'); // .../dbridge
  const outDir = path.join(repoRoot, 'schema');
  fs.mkdirSync(outDir, { recursive: true });

  const outPath = path.join(outDir, `${schema}_schema_snapshot.json`);
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        source: {
          kiroMcpPath,
          serverName,
          command,
          args,
          database: schema,
          host: env.MYSQL_HOST,
          port: env.MYSQL_PORT,
          user: env.MYSQL_USER,
        },
        stats: {
          tableCount: snapshotTables.length,
          columnCount: columns.length,
          indexRowCount: indexes.length,
        },
        tables: snapshotTables,
      },
      null,
      2,
    ),
  );

  const topBySize = [...snapshotTables]
    .map((t) => ({
      name: t.name,
      approxRows: t.approxRows,
      totalBytes: Number(t.dataBytes ?? 0) + Number(t.indexBytes ?? 0),
    }))
    .sort((a, b) => (b.totalBytes ?? 0) - (a.totalBytes ?? 0))
    .slice(0, 15);

  process.stdout.write(
    JSON.stringify(
      {
        ok: true,
        outPath,
        database: schema,
        tableCount: snapshotTables.length,
        columnCount: columns.length,
        topTablesByBytes: topBySize,
      },
      null,
      2,
    ) + '\n',
  );

  await transport.close();
}

main().catch((e) => die(e?.stack ?? String(e)));
