import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ConfigStorage, ensureMasterKey, encrypt, decrypt, generateMasterKey } from '../../src/storage/index.js';

describe('Crypto', () => {
  const testMasterKey = generateMasterKey();

  describe('encrypt/decrypt', () => {
    it('should encrypt and decrypt text correctly', () => {
      const plaintext = 'my-secret-password';
      const encrypted = encrypt(plaintext, testMasterKey);
      const decrypted = decrypt(encrypted, testMasterKey);
      expect(decrypted).toBe(plaintext);
    });

    it('should produce different ciphertext for same plaintext', () => {
      const plaintext = 'my-secret-password';
      const encrypted1 = encrypt(plaintext, testMasterKey);
      const encrypted2 = encrypt(plaintext, testMasterKey);
      expect(encrypted1).not.toBe(encrypted2);
    });

    it('should fail with wrong master key', () => {
      const plaintext = 'my-secret-password';
      const encrypted = encrypt(plaintext, testMasterKey);
      const wrongKey = generateMasterKey();
      expect(() => decrypt(encrypted, wrongKey)).toThrow();
    });

    it('should handle empty string', () => {
      const plaintext = '';
      const encrypted = encrypt(plaintext, testMasterKey);
      const decrypted = decrypt(encrypted, testMasterKey);
      expect(decrypted).toBe(plaintext);
    });

    it('should handle unicode characters', () => {
      const plaintext = '密码123!@#中文';
      const encrypted = encrypt(plaintext, testMasterKey);
      const decrypted = decrypt(encrypted, testMasterKey);
      expect(decrypted).toBe(plaintext);
    });
  });

  describe('generateMasterKey', () => {
    it('should generate 64-character hex string', () => {
      const key = generateMasterKey();
      expect(key).toHaveLength(64);
      expect(/^[0-9a-f]+$/.test(key)).toBe(true);
    });

    it('should generate unique keys', () => {
      const key1 = generateMasterKey();
      const key2 = generateMasterKey();
      expect(key1).not.toBe(key2);
    });
  });
});

describe('ConfigStorage', () => {
  let tempDir: string;
  let dbPath: string;
  let keyPath: string;
  let storage: ConfigStorage;

  beforeEach(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-mysql-test-'));
    dbPath = path.join(tempDir, 'config.db');
    keyPath = path.join(tempDir, 'master.key');
    const masterKey = ensureMasterKey(keyPath);
    storage = new ConfigStorage(dbPath, masterKey);

    // Ensure async init finishes before tests (and before teardown deletes the temp dir)
    await storage.listConnections();
  });

  afterEach(() => {
    storage.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  describe('Connection Management', () => {
    it('should add and retrieve a connection', async () => {
      const id = await storage.addConnection({
        name: 'test-conn',
        host: '127.0.0.1',
        port: 3306,
        username: 'root',
        password: 'secret',
        database: 'testdb',
      });

      const conn = await storage.getConnection(id);
      expect(conn).not.toBeNull();
      expect(conn!.name).toBe('test-conn');
      expect(conn!.host).toBe('127.0.0.1');
      expect(conn!.port).toBe(3306);
      expect(conn!.username).toBe('root');
      expect(conn!.password).toBe('secret');
      expect(conn!.database).toBe('testdb');
    });

    it('should list all connections', async () => {
      await storage.addConnection({ name: 'conn1', username: 'user1' });
      await storage.addConnection({ name: 'conn2', username: 'user2' });
      await storage.addConnection({ name: 'conn3', username: 'user3' });

      const connections = await storage.listConnections();
      expect(connections).toHaveLength(3);
      expect(connections.map(c => c.name).sort()).toEqual(['conn1', 'conn2', 'conn3']);
    });

    it('should update a connection', async () => {
      const id = await storage.addConnection({
        name: 'test-conn',
        username: 'root',
        password: 'old-password',
      });

      await storage.updateConnection(id, {
        password: 'new-password',
        host: '192.168.1.1',
      });

      const conn = await storage.getConnection(id);
      expect(conn!.password).toBe('new-password');
      expect(conn!.host).toBe('192.168.1.1');
    });

    it('should delete a connection', async () => {
      const id = await storage.addConnection({ name: 'test-conn', username: 'root' });
      expect(await storage.getConnection(id)).not.toBeNull();

      await storage.deleteConnection(id);
      expect(await storage.getConnection(id)).toBeNull();
    });

    it('should get connection by name', async () => {
      await storage.addConnection({ name: 'my-conn', username: 'root' });

      const conn = await storage.getConnectionByName('my-conn');
      expect(conn).not.toBeNull();
      expect(conn!.name).toBe('my-conn');
    });
  });

  describe('Profile Management', () => {
    it('should add and retrieve a profile', async () => {
      const connId = await storage.addConnection({ name: 'conn1', username: 'root' });
      const profileId = await storage.addProfile({
        name: 'dev',
        description: 'Development profile',
        connectionIds: [connId],
        defaultConnectionId: connId,
      });

      const profile = await storage.getProfile(profileId);
      expect(profile).not.toBeNull();
      expect(profile!.name).toBe('dev');
      expect(profile!.description).toBe('Development profile');
      expect(profile!.connections).toHaveLength(1);
      expect(profile!.defaultConnectionId).toBe(connId);
    });

    it('should list all profiles', async () => {
      await storage.addProfile({ name: 'dev' });
      await storage.addProfile({ name: 'staging' });
      await storage.addProfile({ name: 'prod' });

      const profiles = await storage.listProfiles();
      expect(profiles).toHaveLength(3);
    });

    it('should update profile connections', async () => {
      const conn1 = await storage.addConnection({ name: 'conn1', username: 'root' });
      const conn2 = await storage.addConnection({ name: 'conn2', username: 'root' });
      const profileId = await storage.addProfile({
        name: 'test',
        connectionIds: [conn1],
      });

      await storage.updateProfile(profileId, {
        connectionIds: [conn1, conn2],
        defaultConnectionId: conn2,
      });

      const profile = await storage.getProfile(profileId);
      expect(profile!.connections).toHaveLength(2);
      expect(profile!.defaultConnectionId).toBe(conn2);
    });
  });

  describe('Settings Management', () => {
    it('should set and get settings', async () => {
      await storage.setSetting('theme', 'dark');
      await storage.setSetting('language', 'zh-CN');

      expect(await storage.getSetting('theme')).toBe('dark');
      expect(await storage.getSetting('language')).toBe('zh-CN');
      expect(await storage.getSetting('nonexistent')).toBeNull();
    });

    it('should get all settings', async () => {
      await storage.setSetting('key1', 'value1');
      await storage.setSetting('key2', 'value2');

      const settings = await storage.getAllSettings();
      expect(settings.key1).toBe('value1');
      expect(settings.key2).toBe('value2');
    });
  });

  describe('Export/Import', () => {
    it('should export all data', async () => {
      await storage.addConnection({ name: 'conn1', username: 'root' });
      await storage.addProfile({ name: 'dev' });
      await storage.setSetting('theme', 'dark');

      const data = await storage.exportData();
      expect(data.connections).toHaveLength(1);
      expect(data.profiles).toHaveLength(1);
      expect(data.settings.theme).toBe('dark');
    });
  });
});
