import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import Icon from '../components/Icon';
import AppDialog from '../components/AppDialog';

export type SavedKey = {slot:number; token:string};
type Listing = {cards:{key:SavedKey; preview:string}[]; skipped:number};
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
    removed:(key:SavedKey) => setLibrary(previous => previous.listing ? {listing:{
      ...previous.listing, cards:previous.listing.cards.filter(card => card.key.token !== key.token),
    }} : previous),
  };
}

export default function SavedSignatures({library,selected,disabled,onSelect,reload,onDelete}:{
  library:SavedLibrary; selected?:SavedKey; disabled:boolean;
  onSelect:(key:SavedKey) => void; reload:() => void; onDelete:(key:SavedKey) => void;
}) {
  const {listing,error} = library;
  return <div className="signature-saved">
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
      {listing?.cards.map(({key,preview}) => <li key={key.token} className="signature-saved-item">
        <button type="button" className="signature-saved-card" aria-pressed={selected?.token === key.token}
          disabled={disabled} onClick={() => onSelect(key)}>
          <span><img alt="" src={preview} loading="lazy" draggable={false} /></span>
          Saved signature {key.slot}
        </button>
        <button type="button" className="sign-tool-button sign-delete signature-saved-delete"
          aria-label={'Delete saved signature ' + key.slot} title="Delete saved signature" disabled={disabled}
          onClick={event => {
            event.currentTarget.focus({preventScroll:true});
            onDelete(key);
          }}><Icon name="trash" /></button>
      </li>)}
    </ul>}
  </div>;
}

export function DeleteSavedSignatureDialog({signature,onClosed}:{
  signature:SavedKey; onClosed:(deleted:boolean) => void;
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
      <p>Delete saved signature {signature.slot} from the library? Placed copies stay in their documents.</p>
      {error && <p className="selection-error" role="alert">{error}</p>}
      <div className="sign-close-actions">
        <button ref={cancelButton} type="button" autoFocus className="button button-secondary" disabled={pending} onClick={dismiss}>Cancel</button>
        <button type="button" className="button button-secondary button-destructive" disabled={pending}
          onClick={() => void confirm(close)}>{pending ? 'Deleting…' : 'Delete'}</button>
      </div>
    </div>}
  </AppDialog>;
}
