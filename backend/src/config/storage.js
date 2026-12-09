const { createClient } = require('@supabase/supabase-js');
const WebSocket = require('ws');

/**
 * Storage abstraction:
 * - Uses Supabase private Storage bucket in production and whenever configured.
 * - Uses an in-memory object store ONLY in NODE_ENV=test when Supabase credentials
 *   are absent, ensuring tests never depend on external network state while still
 *   keeping production 100% backed by Supabase private Storage.
 */
let storageDriver = null;

function createSupabaseStorageDriver(config) {
  const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { transport: WebSocket },
  });
  const bucket = config.SUPABASE_STORAGE_BUCKET;

  return {
    type: 'supabase',
    async upload(storagePath, buffer, mimeType) {
      const { error } = await supabase.storage.from(bucket).upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: false,
      });
      if (error) {
        throw new Error(`Storage upload failed: ${error.message}`);
      }
    },
    async download(storagePath) {
      const { data, error } = await supabase.storage.from(bucket).download(storagePath);
      if (error || !data) {
        throw new Error(`Storage download failed: ${error ? error.message : 'Object not found'}`);
      }
      const arrayBuffer = await data.arrayBuffer();
      return Buffer.from(arrayBuffer);
    },
    async remove(storagePath) {
      const { error } = await supabase.storage.from(bucket).remove([storagePath]);
      if (error) {
        throw new Error(`Storage delete failed: ${error.message}`);
      }
    },
  };
}

function createTestMemoryStorageDriver() {
  const objects = new Map();

  return {
    type: 'test-memory',
    async upload(storagePath, buffer, mimeType) {
      objects.set(storagePath, { buffer: Buffer.from(buffer), mimeType });
    },
    async download(storagePath) {
      const item = objects.get(storagePath);
      if (!item) {
        throw new Error('Object not found in test storage.');
      }
      return Buffer.from(item.buffer);
    },
    async remove(storagePath) {
      objects.delete(storagePath);
    },
    _clear() {
      objects.clear();
    },
  };
}

function initStorage(config) {
  if (config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY) {
    storageDriver = createSupabaseStorageDriver(config);
    return storageDriver;
  }

  if (config.NODE_ENV === 'test') {
    storageDriver = createTestMemoryStorageDriver();
    return storageDriver;
  }

  throw new Error(
    'Supabase Storage credentials (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are required.'
  );
}

function getStorage() {
  if (!storageDriver) {
    throw new Error('Storage driver not initialized. Call initStorage(config) first.');
  }
  return storageDriver;
}

function resetStorageForTests() {
  if (storageDriver && typeof storageDriver._clear === 'function') {
    storageDriver._clear();
  }
  storageDriver = null;
}

module.exports = {
  initStorage,
  getStorage,
  resetStorageForTests,
};
