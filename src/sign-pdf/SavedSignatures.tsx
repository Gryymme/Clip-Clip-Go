import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import Icon from '../components/Icon';
import AppDialog from '../components/AppDialog';

export type SavedKey = {slot:number; token:string};
type SavedCard = {key:SavedKey; name?:string; preview:string};
type Listing = {cards:SavedCard[]; skipped:number};
const renameLimit = 18;
const cardName = (card:SavedCard) => card.name ?? 'Saved signature ' + card.key.slot;
export type SavedLibrary = {listing?:Listing; error?:string};

export function useSavedSignatures(active:boolean) {
  const [library,setLibrary] = useState<SavedLibrary>({});
  const [revision,reload] = useState(0);
  const request = useRef<Promise<Listing> | null>(null);
  useEffect(() => {
    let current = true;
    setLibrary({});
    if (active) {
      request.current ??= invoke<Listing>('list_saved_signatures').finally(() => { request.current = null; });
      void request.current.then(
        listing => { if (current) setLibrary({listing}); },
        cause => { if (current) setLibrary({error:typeof cause === 'string' ? cause : 'Could not load saved signatures.'}); },
      );
    }
    return () => { current = false; };
  }, [active,revision]);
  return {
    library,
    reload:() => reload(value => value + 1),
    rename:async (key:SavedKey,name:string) => {
      const accepted = await invoke<string>('rename_saved_signature',{key,name});
      setLibrary(previous => previous.listing ? {listing:{
        ...previous.listing, cards:previous.listing.cards.map(card =>
          card.key.token === key.token ? {...card,name:accepted} : card),
      }} : previous);
    },
    removed:(key:SavedKey) => setLibrary(previous => previous.listing ? {listing:{
      ...previous.listing, cards:previous.listing.cards.filter(card => card.key.token !== key.token),
    }} : previous),
  };
}

export default function SavedSignatures({library,selected,disabled,onSelect,reload,onDelete,onRename,onRenaming}:{
  library:SavedLibrary; selected?:SavedKey; disabled:boolean;
  onSelect:(key:SavedKey) => void; reload:() => void; onDelete:(key:SavedKey) => void;
  onRename:(key:SavedKey,name:string) => Promise<void>; onRenaming:(pending:boolean) => void;
}) {
  const {listing,error} = library;
  const [editing,setEditing] = useState<SavedCard>();
  const [name,setName] = useState('');
  const [renameError,setRenameError] = useState('');
  const [saving,setSaving] = useState(false);
  const committing = useRef(false);
  const card = useRef<HTMLLIElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    if (editing) {
      input.current?.focus({preventScroll:true});
      input.current?.select();
    } else if (restoreFocus.current) {
      restoreFocus.current.focus({preventScroll:true});
      restoreFocus.current = null;
    }
  }, [editing]);

  function finish(returnFocus:boolean) {
    if (returnFocus) restoreFocus.current = card.current?.querySelector('.signature-saved-rename') ?? null;
    setRenameError('');
    setEditing(undefined);
  }

  async function save(returnFocus:boolean) {
    if (!editing || committing.current) return;
    const next = name.trim();
    if (!next) {
      setRenameError('Enter a signature name.');
      return;
    }
    if (next === cardName(editing)) {
      finish(returnFocus);
      return;
    }
    committing.current = true;
    setSaving(true);
    onRenaming(true);
    setRenameError('');
    try {
      await onRename(editing.key,next);
      finish(returnFocus);
    } catch (cause) {
      setRenameError(typeof cause === 'string' ? cause : 'Could not rename the saved signature.');
    } finally {
      setSaving(false);
      onRenaming(false);
      committing.current = false;
    }
  }

  useEffect(() => {
    if (!editing) return;
    const clickAway = (event:PointerEvent) => {
      if (event.button === 0 && event.target instanceof Node && !card.current?.contains(event.target)) void save(false);
    };
    window.addEventListener('pointerdown',clickAway,true);
    return () => window.removeEventListener('pointerdown',clickAway,true);
  });
  return <div className="signature-saved">
    {renameError && <p className="selection-error" role="alert">{renameError}</p>}
    {(!listing && !error) && <p className="field-help" role="status">Loading saved signatures…</p>}
    {error && <div className="signature-saved-message">
      <p className="selection-error" role="alert">{error}</p>
      <button type="button" className="button button-secondary" disabled={disabled} onClick={reload}>Retry</button>
    </div>}
    {listing?.skipped ? <div className="signature-saved-message">
      <p className="field-help" role="status">Some saved signatures could not be opened. Their protected records were kept.</p>
      <button type="button" className="button button-secondary" disabled={disabled} onClick={reload}>Reload</button>
    </div> : null}
    {listing && !listing.cards.length && <p className="field-help">
      {listing.skipped ? 'Draw or upload a new signature to add it here.' : 'No saved signatures. Draw or upload a signature to save it here.'}
    </p>}
    {Boolean(listing?.cards.length) && <ul className="signature-saved-cards" aria-label="Saved signatures">
      {listing?.cards.map(item => {
        const {key,preview} = item;
        const label = cardName(item);
        const active = key.token === editing?.key.token;
        return <li key={key.token} ref={active ? card : undefined} className="signature-saved-item" data-editing={active}
          onKeyDown={event => {
            if (!active || event.nativeEvent.isComposing || event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            if (!committing.current) finish(true);
          }}>
          <button type="button" className="signature-saved-card" aria-pressed={selected?.token === key.token}
            aria-label={label} aria-disabled={active || undefined} disabled={disabled} onClick={() => { if (!active) onSelect(key); }}>
            <span className="signature-saved-preview"><img alt="" src={preview} loading="lazy" draggable={false} /></span>
            <span className="signature-saved-name" title={label} dir="auto">{label}</span>
          </button>
          {active && <div className="signature-saved-name-editor"><input ref={input} className="signature-saved-name-input" aria-label="Signature name" dir="auto"
            maxLength={renameLimit} readOnly={saving} value={name} aria-invalid={Boolean(renameError)}
            onChange={event => {
              const value = event.currentTarget.value.slice(0,renameLimit).replace(/[\uD800-\uDBFF]$/, '');
              setName(value);
              setRenameError('');
            }}
            onBlur={event => { if (!card.current?.contains(event.relatedTarget)) void save(false); }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing || event.key !== 'Enter') return;
              event.preventDefault();
              event.stopPropagation();
              void save(true);
            }} /></div>}
          <div className="signature-saved-actions">
            <button type="button" className="sign-tool-button signature-saved-rename"
              aria-label={'Rename ' + label} title="Rename saved signature" disabled={disabled}
              onClick={() => {
                if (active) input.current?.focus({preventScroll:true});
                else if (!editing && !committing.current) { setEditing(item); setName(label); }
              }}><Icon name="pencil" /></button>
            <button type="button" className="sign-tool-button sign-delete signature-saved-delete"
              aria-label={'Delete ' + label} title="Delete saved signature" disabled={disabled || active}
              onClick={event => {
                event.currentTarget.focus({preventScroll:true});
                onDelete(key);
              }}><Icon name="trash" /></button>
          </div>
        </li>;
      })}
    </ul>}
  </div>;
}

export function DeleteSavedSignatureDialog({signature,name,onClosed}:{
  signature:SavedKey; name?:string; onClosed:(deleted:boolean) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const removed = useRef(false);
  const cancelButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    cancelButton.current?.focus({preventScroll:true});
  }, []);

  async function confirm(close:() => void) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError('');
    try {
      await invoke('delete_saved_signature',{key:signature});
      removed.current = true;
      close();
    } catch (cause) {
      setError(typeof cause === 'string' ? cause : 'Could not delete the saved signature.');
      running.current = false;
      setPending(false);
    }
  }

  return <AppDialog title="Delete saved signature" pending={pending} onClosed={() => onClosed(removed.current)}>
    {({close,dismiss}) => <div className="signature-delete-confirm">
      <p>Delete {name ?? 'saved signature ' + signature.slot} from the library? Placed copies stay in their documents.</p>
      {error && <p className="selection-error" role="alert">{error}</p>}
      <div className="sign-close-actions">
        <button ref={cancelButton} type="button" autoFocus className="button button-secondary" disabled={pending} onClick={dismiss}>Cancel</button>
        <button type="button" className="button button-secondary button-destructive" disabled={pending}
          onClick={() => void confirm(close)}>{pending ? 'Deleting…' : 'Delete'}</button>
      </div>
    </div>}
  </AppDialog>;
}
