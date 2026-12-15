"""Persistencia de análisis: Firestore (emulador en local) con respaldo en memoria.

Si FIRESTORE_EMULATOR_HOST (o credenciales reales) están configurados se usa Firestore,
colección `analyses`. Si Firestore no está disponible, el orquestador sigue funcionando con un
almacén en memoria y lo indica en /api/health (backend = "memory").
"""
import logging
import os
import threading

log = logging.getLogger("orquestador.storage")
COLLECTION = "analyses"


class MemoryStorage:
    backend = "memory"

    def __init__(self):
        self._items: dict[str, dict] = {}
        self._lock = threading.Lock()

    def save(self, item: dict) -> None:
        with self._lock:
            self._items[item["id"]] = item

    def get(self, item_id: str) -> dict | None:
        return self._items.get(item_id)

    def list(self, patient_code: str | None, limit: int) -> list[dict]:
        items = [i for i in self._items.values() if not patient_code or i.get("patient_code") == patient_code]
        return sorted(items, key=lambda i: i["created_at"], reverse=True)[:limit]


class FirestoreStorage:
    backend = "firestore"

    def __init__(self, project: str):
        from google.cloud import firestore

        self._db = firestore.Client(project=project)
        self._col = self._db.collection(COLLECTION)
        self._fallback = MemoryStorage()
        self._col.limit(1).get(timeout=5)   # comprueba la conexión al arrancar

    def save(self, item: dict) -> None:
        try:
            self._col.document(item["id"]).set(item, timeout=5)
        except Exception as e:  # nunca perder el resultado por un fallo de persistencia
            log.warning("Firestore no disponible (%s); guardado en memoria.", e)
            self._fallback.save(item)

    def get(self, item_id: str) -> dict | None:
        try:
            doc = self._col.document(item_id).get(timeout=5)
            return doc.to_dict() if doc.exists else self._fallback.get(item_id)
        except Exception:
            return self._fallback.get(item_id)

    def list(self, patient_code: str | None, limit: int) -> list[dict]:
        try:
            items = [d.to_dict() for d in self._col.stream(timeout=5)]
        except Exception:
            items = []
        items += self._fallback.list(None, 10_000)
        items = [i for i in items if not patient_code or i.get("patient_code") == patient_code]
        return sorted(items, key=lambda i: i["created_at"], reverse=True)[:limit]


def get_storage():
    if os.getenv("FIRESTORE_EMULATOR_HOST") or os.getenv("GOOGLE_APPLICATION_CREDENTIALS"):
        try:
            storage = FirestoreStorage(os.getenv("FIREBASE_PROJECT_ID", "acralis-dev"))
            log.info("Persistencia: Firestore")
            return storage
        except Exception as e:
            log.warning("No se pudo conectar a Firestore (%s); uso memoria.", e)
    return MemoryStorage()
