const SAVE = 'save';
export async function openStore(manifest) {
  const name = 'operation-bean-' + manifest.campaignId + '-' + manifest.mode + '-v1';
  const db = await new Promise((resolve,reject) => {
    const request = indexedDB.open(name,1);
    request.onupgradeneeded = () => request.result.createObjectStore('progress');
    request.onerror = request.onblocked = () => reject(new Error('storage'));
    request.onsuccess = () => resolve(request.result);
  });
  db.onversionchange = () => db.close();
  function transaction(mode, action) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction('progress',mode);
      const request = action(tx.objectStore('progress'));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(new Error('storage'));
    });
  }
  return {
    load: () => transaction('readonly',store => store.get(SAVE)),
    write: value => transaction('readwrite',store => store.put(value,SAVE)),
    clear: () => transaction('readwrite',store => store.delete(SAVE))
  };
}
