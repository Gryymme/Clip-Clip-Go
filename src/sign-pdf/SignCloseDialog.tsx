
import AppDialog from '../components/AppDialog';

export default function SignCloseDialog({pending, error, fromMain, onClosed, stage, discard}: {
  pending:boolean;
  error:string;
  fromMain:boolean;
  onClosed:() => void;
  stage:(close:() => void) => void;
  discard:(close:() => void) => void;
}) {
  return <AppDialog title="Save your PDF edits?" pending={pending} onClosed={onClosed}>{({close}) => <>
    <p className="field-help">{fromMain ? 'Resolve these changes before closing ClipClipGO.' : 'Keep these changes in this session and export a copy from Sign PDF.'}</p>
    {error && <p role="alert" className="selection-error">{error}</p>}
    <div className="sign-close-actions">
      <button type="button" className="button button-secondary button-destructive button-file-remove" disabled={pending} onClick={() => discard(close)}>Do not save</button>
      <button type="button" className="button button-primary" disabled={pending} onClick={() => stage(close)}>{pending ? 'Closing…' : 'Save and close'}</button>
    </div>
  </>}</AppDialog>;
}
