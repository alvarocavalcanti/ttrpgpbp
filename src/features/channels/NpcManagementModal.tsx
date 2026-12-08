import { Avatar } from '../../components/Avatar';
import { useRef, useState } from 'react'
import type { Database } from '../../types/database'
import { useChannelNpcs } from './useChannelNpcs'
import { IconPicker } from '../chat/IconPicker'
import { randomNpcIconUrl, isNpcIconUrl } from '../chat/npcIcons'
import { useImageUpload } from '../../hooks/useImageUpload'
import { useEscapeToClose } from '../../hooks/useEscapeToClose'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useToast } from '../../contexts/ToastContext'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { MAX_NPC_NAME_LENGTH } from '../../constants'

type Npc = Database['public']['Tables']['channel_npcs']['Row']

interface NpcManagementModalProps {
  channelId: string
  onClose: () => void
  onUpdate: () => void
}

// GM-only roster management: rename, re-picture, delete, or add NPCs.
// RLS already restricts channel_npcs writes to the channel GM.
export function NpcManagementModal({ channelId, onClose, onUpdate }: NpcManagementModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const [pickingForId, setPickingForId] = useState<string | 'new' | null>(null)
  // IconPicker nests its own dialog with its own Escape handling — let it
  // handle Escape first; only close the modal when no picker is open.
  useEscapeToClose(() => {
    if (!pickingForId) onClose()
  })
  useFocusTrap(dialogRef)
  const { addToast } = useToast()
  const { npcs, loading, error, refetch, createNpc, renameNpc, repictureNpc, deleteNpc } = useChannelNpcs(channelId)
  const { uploadEnabled, settingsLoading, uploading, uploadImage } = useImageUpload(channelId)

  const [newName, setNewName] = useState('')
  const [newAvatar, setNewAvatar] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [deletingNpc, setDeletingNpc] = useState<Npc | null>(null)
  // Validation is inline, not a toast: the message has to point at the field
  // the GM must fix. The field discriminator keeps the add and rename forms
  // from showing each other's error.
  const [nameError, setNameError] = useState<{ field: 'add' | 'rename'; message: string } | null>(null)
  // Clear only the error the acting form owns: typing in Add must not make an
  // open rename error vanish while its field is still empty.
  const clearNameError = (field: 'add' | 'rename') => {
    setNameError(prev => (prev?.field === field ? null : prev))
  }

  const handleAdd = async () => {
    const name = newName.trim()
    if (!name) {
      setNameError({ field: 'add', message: 'Enter a name for the NPC.' })
      return
    }
    const ok = await createNpc(name, newAvatar || randomNpcIconUrl())
    if (ok) {
      clearNameError('add')
      addToast(`NPC ${name} created.`, 'success')
      setNewName('')
      setNewAvatar(null)
      onUpdate()
    } else {
      addToast('Failed to create NPC.', 'error')
    }
  }

  const handleRename = async () => {
    if (!editingId) return
    const name = editName.trim()
    if (!name) {
      setNameError({ field: 'rename', message: 'Enter a name for the NPC.' })
      return
    }
    const ok = await renameNpc(editingId, name)
    if (ok) {
      clearNameError('rename')
      addToast(`NPC renamed to ${name}.`, 'success')
      onUpdate()
    } else {
      addToast('Failed to rename NPC.', 'error')
    }
    setEditingId(null)
  }

  const handleDelete = async (npc: Npc) => {
    setDeletingNpc(null)
    const ok = await deleteNpc(npc.id)
    if (ok) {
      addToast(`NPC ${npc.name} deleted.`, 'success')
      onUpdate()
    } else {
      addToast('Failed to delete NPC.', 'error')
    }
  }

  const handleRepicture = async (id: string, avatarUrl: string) => {
    const ok = await repictureNpc(id, avatarUrl)
    if (ok) onUpdate()
    else addToast('Failed to update portrait.', 'error')
  }

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>, id: string | 'new') => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const publicUrl = await uploadImage(file, 'npc')
      if (!publicUrl) return
      if (id === 'new') {
        setNewAvatar(publicUrl)
      } else {
        await handleRepicture(id, publicUrl)
      }
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to upload image.', 'error')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-600 bg-opacity-75 dark:bg-gray-900 dark:bg-opacity-80">
      <div className="fixed inset-0" aria-hidden="true" onClick={onClose}></div>
      <div
        ref={dialogRef}
        className="relative bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-lg mx-4 p-6 max-h-[80vh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Manage NPCs"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">NPCs</h3>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 min-w-11 items-center justify-center text-gray-400 dark:text-gray-400 hover:text-gray-600 dark:hover:text-gray-400"
            aria-label="Close NPC management"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        {error && (
          <div role="alert" className="mb-4 p-3 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/30 rounded flex justify-between items-center">
            <span>Couldn't load your NPCs.</span>
            <button type="button" onClick={() => refetch()} className="font-semibold hover:underline">Retry</button>
          </div>
        )}
        {loading ? (
          <div className="animate-pulse space-y-4 py-1">
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4"></div>
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/2"></div>
          </div>
        ) : (
          <>
            {!error && npcs.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400 py-4">
                No NPCs yet. Create one below, or speak as a new NPC from the composer.
              </p>
            ) : (
              <ul className="space-y-2 mb-4">
                {npcs.map(npc => (
                  <li key={npc.id} className="flex flex-col gap-2 p-2 rounded-md bg-gray-50 dark:bg-gray-900 sm:flex-row sm:items-center sm:gap-3">
                    <div className="flex min-w-0 items-center gap-3 sm:flex-1">
                      {npc.avatar_url ? (
                        <Avatar className={`h-10 w-10 rounded-full flex-shrink-0 ${isNpcIconUrl(npc.avatar_url) ? 'dark:invert' : ''}`} src={npc.avatar_url} alt="" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="h-10 w-10 rounded-full bg-parchment-border dark:bg-parchment-border-dark flex items-center justify-center text-parchment-ink dark:text-parchment-ink-dark font-serif flex-shrink-0">
                          {npc.name[0]?.toUpperCase() || '?'}
                        </div>
                      )}
                      {editingId === npc.id ? (
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <input
                              value={editName}
                              onChange={(e) => { setEditName(e.target.value); clearNameError('rename') }}
                              maxLength={MAX_NPC_NAME_LENGTH}
                              aria-label="NPC name"
                              aria-invalid={nameError?.field === 'rename' || undefined}
                              aria-describedby={nameError?.field === 'rename' ? 'npc-rename-error' : undefined}
                              className="min-w-0 flex-1 min-h-11 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md text-sm px-3 focus:ring-indigo-500 focus:border-indigo-500"
                              autoFocus
                              onKeyDown={(e) => { if (e.key === 'Enter') handleRename(); if (e.key === 'Escape') { setEditingId(null); clearNameError('rename') } }}
                            />
                            <button
                              type="button"
                              onClick={handleRename}
                              className="inline-flex min-h-11 min-w-11 items-center justify-center text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-200 font-medium shrink-0"
                            >
                              Save
                            </button>
                          </div>
                          {nameError?.field === 'rename' && (
                            <p id="npc-rename-error" role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">{nameError.message}</p>
                          )}
                        </div>
                      ) : (
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{npc.name}</p>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1 sm:flex-shrink-0">
                      {editingId === npc.id ? (
                        <button type="button" onClick={() => { setEditingId(null); clearNameError('rename') }} className="h-11 w-11 flex items-center justify-center text-gray-400 dark:text-gray-400 hover:text-gray-600 dark:hover:text-gray-400" aria-label="Cancel rename">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => { setEditingId(npc.id); setEditName(npc.name); clearNameError('rename') }}
                          className="h-11 w-11 flex items-center justify-center text-gray-400 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400"
                          aria-label={`Rename ${npc.name}`}
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPickingForId(npc.id)}
                        className="h-11 w-11 flex items-center justify-center text-gray-400 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400"
                        aria-label={`Choose portrait for ${npc.name}`}
                        title="Choose portrait"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRepicture(npc.id, randomNpcIconUrl())}
                        className="h-11 w-11 flex items-center justify-center text-gray-400 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400"
                        aria-label={`Randomize portrait for ${npc.name}`}
                        title="Random portrait"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                      </button>
                      <label className="h-11 w-11 flex items-center justify-center text-gray-400 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer focus-within:ring-2 focus-within:ring-primary-500 disabled:opacity-50" title="Upload portrait">
                        <input
                          type="file"
                          accept="image/*"
                          aria-label={`Upload portrait for ${npc.name}`}
                          disabled={uploading || !uploadEnabled || settingsLoading}
                          onChange={(e) => handleUpload(e, npc.id)}
                          className="sr-only"
                        />
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                      </label>
                      <button
                        type="button"
                        onClick={() => setDeletingNpc(npc)}
                        className="h-11 w-11 flex items-center justify-center text-gray-400 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400"
                        aria-label={`Delete ${npc.name}`}
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="border-t border-gray-100 dark:border-gray-700 pt-4">
              <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100 uppercase tracking-wider mb-2">Add NPC</h4>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={newName}
                  onChange={(e) => { setNewName(e.target.value); clearNameError('add') }}
                  placeholder="NPC name"
                  aria-label="New NPC name"
                  aria-invalid={nameError?.field === 'add' || undefined}
                  aria-describedby={nameError?.field === 'add' ? 'new-npc-name-error' : undefined}
                  maxLength={MAX_NPC_NAME_LENGTH}
                  className="w-full min-h-11 sm:w-auto sm:min-w-0 sm:flex-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md text-sm px-3 focus:ring-indigo-500 focus:border-indigo-500"
                  onKeyDown={(e) => { if (e.key === 'Enter') handleAdd() }}
                />
                {newAvatar ? (
                  <Avatar className={`h-8 w-8 rounded-full flex-shrink-0 ${isNpcIconUrl(newAvatar) ? 'dark:invert' : ''}`} src={newAvatar} alt="New NPC portrait preview" referrerPolicy="no-referrer" />
                ) : (
                  <div className="h-8 w-8 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-gray-500 dark:text-gray-400 flex-shrink-0">
                    <span className="text-xs font-medium">?</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setPickingForId('new')}
                  className="h-11 w-11 flex items-center justify-center text-gray-400 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400"
                  aria-label="Choose portrait for new NPC"
                  title="Choose portrait"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                </button>
                <button
                  type="button"
                  onClick={() => setNewAvatar(randomNpcIconUrl())}
                  className="h-11 w-11 flex items-center justify-center text-gray-400 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400"
                  aria-label="Randomize new NPC portrait"
                  title="Random portrait"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                </button>
                <label className="h-11 w-11 flex items-center justify-center text-gray-400 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer focus-within:ring-2 focus-within:ring-primary-500 disabled:opacity-50" title="Upload portrait">
                  <input
                    type="file"
                    accept="image/*"
                    aria-label="Upload new NPC portrait"
                    disabled={uploading || !uploadEnabled || settingsLoading}
                    onChange={(e) => handleUpload(e, 'new')}
                    className="sr-only"
                  />
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                </label>
                <button
                  type="button"
                  onClick={handleAdd}
                  className="shrink-0 inline-flex min-h-11 items-center justify-center px-3 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
                >
                  Add
                </button>
              </div>
              {nameError?.field === 'add' && (
                <p id="new-npc-name-error" role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{nameError.message}</p>
              )}
              <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                Looking for token art?{' '}
                <a
                  href="https://youseethis.blog"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  You See This
                </a>{' '}
                is a recommended source.
              </p>
            </div>
          </>
        )}
      </div>

      {pickingForId && (
        <IconPicker
          onPick={(url) => {
            if (pickingForId === 'new') {
              setNewAvatar(url)
            } else {
              void handleRepicture(pickingForId, url)
            }
            setPickingForId(null)
          }}
          onClose={() => setPickingForId(null)}
        />
      )}

      {deletingNpc && (
        <ConfirmDialog
          title={`Delete NPC "${deletingNpc.name}"?`}
          description="Past messages keep their name and portrait."
          confirmLabel="Delete"
          onConfirm={() => handleDelete(deletingNpc)}
          onClose={() => setDeletingNpc(null)}
        />
      )}
    </div>
  )
}
