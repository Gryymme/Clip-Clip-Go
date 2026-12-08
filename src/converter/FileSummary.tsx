import Disclosure from '../components/Disclosure';
import {displayPath} from '../pathDisplay';
import type { ReactNode } from 'react';
import Icon from '../components/Icon';
import { formatFileSize, type SelectedFile } from './selection';
import { displayDuration } from './conversion';
import type { ConversionController } from './useConversion';
import type { PreviewState } from './preview';
import {SelectionCard} from './SelectionCard';
export const readableSize = (bytes: string) => formatFileSize(bytes).split(' (')[0];
export function Thumbnail({ file, state, onError }: { file: Pick<SelectedFile, 'category'>; state: PreviewState; onError: () => void }) {
  const name = file.category === 'audio' ? 'audio' : file.category === 'document' ? 'document' : file.category === 'video' ? 'video' : 'image';
  const caption = state.status === 'loading' ? 'Loading…' : null;
  return <figure className="file-preview" aria-label={caption ? `${file.category} preview: ${caption}` : `${file.category} file`}>
    {state.status === 'ready' ? <img src={state.image.dataUrl} alt="" onError={onError} width={state.image.width} height={state.image.height} /> : <>
      <Icon name={name} />{caption && <figcaption className="preview-caption" role="status">{caption}</figcaption>}
    </>}
  </figure>;
}
export default function FileSummary({ file, conversion: c, actions, footer }: { file: SelectedFile; conversion: ConversionController; actions: ReactNode; footer: ReactNode }) {
  const dimensions = c.image ? `${c.image.width.toLocaleString()} × ${c.image.height.toLocaleString()} px` : null;
  return <FileCard file={file} preview={c.preview.state} onPreviewError={c.preview.failed} actions={actions} container footer={footer} facts={<><span>{(c.image?.format ?? file.format).toUpperCase()} {c.media ? c.media.video ? 'video' : 'audio' : file.category}</span><span>{readableSize(file.sizeBytes)}</span>{dimensions && <span>{dimensions}</span>}{c.media && <span>{displayDuration(c.media.duration)}</span>}{c.pdf && <span>{c.pdf.pages} {c.pdf.pages === 1 ? 'page' : 'pages'}</span>}</>} />;
}
export function FileCard({file,preview,onPreviewError,actions,facts,container=false,footer}: {file:SelectedFile;preview:PreviewState;onPreviewError:()=>void;actions:ReactNode;facts?:ReactNode;container?:boolean;footer?:ReactNode}) {
  const thumbnail=<Thumbnail file={file} state={preview} onError={onPreviewError} />;
  const content=<>
      <p className="file-facts">{facts ?? <><span>{file.format.toUpperCase()} image</span><span>{readableSize(file.sizeBytes)}</span>{preview.status === 'ready' && preview.image.sourceWidth && preview.image.sourceHeight && <span>{preview.image.sourceWidth.toLocaleString()} × {preview.image.sourceHeight.toLocaleString()} px</span>}</>}</p>
      <Disclosure className="file-location"><summary>File details</summary><dl><div><dt>Full path</dt><dd dir="auto">{displayPath(file.path)}</dd></div><div><dt>Exact size</dt><dd>{formatFileSize(file.sizeBytes)}</dd></div></dl></Disclosure>
  </>;
  if(container)return <SelectionCard title={file.name} preview={thumbnail} actions={actions} footer={footer}>{content}</SelectionCard>;
  return <div className="file-summary">
    {thumbnail}
    <div className="file-summary-content">
      <h3 className="selected-file-name" dir="auto">{file.name}</h3>
      {content}
    </div>
    <div className="file-summary-actions">{actions}</div>
  </div>;
}
