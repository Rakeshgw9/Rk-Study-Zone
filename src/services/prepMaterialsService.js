import {
  collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc,
} from 'firebase/firestore'
import { db, isFirebaseConfigured } from '../firebase/config'
import { fromFirestoreSafe, toFirestoreSafe } from '../lib/firestoreSafe'
import { uid } from '../lib/id'
import { normalizeMaterialType } from '../lib/prepMaterials'

/*
  Admin Prep Materials Vault (separate from portalContent / portalPublished chapters)
  Firestore path: portalMaterials/{portalId}/items/{itemId}
  - Does NOT count toward the chapter 950 KB document limit
  - Syncs across devices for admins / portal owners
  - Falls back to localStorage in demo / local mode
*/

const demoKey = (portalId) => `rk_demo_prep_materials_${portalId}`

function readDemo(portalId) {
  try {
    const raw = localStorage.getItem(demoKey(portalId))
    const parsed = JSON.parse(raw || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeDemo(portalId, items) {
  try {
    localStorage.setItem(demoKey(portalId), JSON.stringify(items))
  } catch {
    throw new Error('Browser storage is full. Please delete older prep materials or free up space.')
  }
}

function toMillis(v) {
  if (typeof v?.toMillis === 'function') return v.toMillis()
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string') {
    const t = Date.parse(v)
    return Number.isFinite(t) ? t : 0
  }
  return 0
}

function normalizeDoc(id, raw = {}, portalId = '') {
  const data = fromFirestoreSafe(raw) || {}
  const updatedAt = toMillis(data.updatedAtMs) || toMillis(data.updatedAt) || Date.now()
  const createdAt = toMillis(data.createdAtMs) || toMillis(data.createdAt) || updatedAt
  return {
    id: String(data.id || id),
    portalId: String(data.portalId || portalId),
    heading: String(data.heading || ''),
    subject: String(data.subject || ''),
    materialType: normalizeMaterialType(data.materialType),
    content: typeof data.content === 'string' ? data.content : '',
    createdAt,
    updatedAt,
    updatedBy: String(data.updatedBy || ''),
  }
}

export async function listPrepMaterials(portalId) {
  if (!portalId) return []
  if (!isFirebaseConfigured) {
    return readDemo(portalId)
      .map((item) => normalizeDoc(item.id, item, portalId))
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }
  const snap = await getDocs(collection(db, 'portalMaterials', String(portalId), 'items'))
  return snap.docs
    .map((d) => normalizeDoc(d.id, d.data(), portalId))
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function savePrepMaterial(portalId, input, user) {
  if (!portalId) throw new Error('Portal ID is required.')
  const now = Date.now()
  const id = input?.id ? String(input.id) : uid('pm')
  const createdAt = toMillis(input?.createdAt) || now
  const record = {
    id,
    portalId: String(portalId),
    heading: String(input.heading || '').trim(),
    subject: String(input.subject || '').trim(),
    materialType: normalizeMaterialType(input.materialType),
    content: typeof input.content === 'string' ? input.content : '',
    createdAtMs: createdAt,
    updatedAtMs: now,
    updatedBy: user?.name || user?.displayName || user?.email || 'Admin',
  }

  if (!isFirebaseConfigured) {
    const all = readDemo(portalId)
    const idx = all.findIndex((x) => String(x.id) === id)
    const saved = normalizeDoc(id, record, portalId)
    if (idx >= 0) all[idx] = saved
    else all.unshift(saved)
    writeDemo(portalId, all)
    return saved
  }

  const ref = doc(db, 'portalMaterials', String(portalId), 'items', id)
  await setDoc(
    ref,
    toFirestoreSafe({
      ...record,
      updatedAt: serverTimestamp(),
      ...(input?.id ? {} : { createdAt: serverTimestamp() }),
    }),
    { merge: true }
  )
  return normalizeDoc(id, record, portalId)
}

export async function deletePrepMaterial(portalId, itemId) {
  if (!portalId || !itemId) return
  if (!isFirebaseConfigured) {
    const next = readDemo(portalId).filter((x) => String(x.id) !== String(itemId))
    writeDemo(portalId, next)
    return
  }
  await deleteDoc(doc(db, 'portalMaterials', String(portalId), 'items', String(itemId)))
}
