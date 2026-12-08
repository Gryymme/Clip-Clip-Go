import Disclosure from '../components/Disclosure';
import {displayPathText} from '../pathDisplay';
import {useRef} from 'react';
import {DropSelection,SelectionCard} from './SelectionCard';
import {FileCard,readableSize} from './FileSummary';
import {ConversionAction, JobStatus} from './ConversionControls';
import type {ConversionController} from './useConversion';
import Icon from '../components/Icon';
import RemoveButton from '../components/RemoveButton';
import {featureResults} from '../queue/session';

export default function MergePdf({conversion:c,selecting}:{conversion:ConversionController;selecting:boolean}) {
  const addButton=useRef<HTMLButtonElement>(null);
  const locked=c.busy || c.adding || selecting || c.probing || c.engineLoading;
  function remove(index:number) {
    c.removeMergeFile(index);
    requestAnimationFrame(()=>(document.getElementById(`pdf-remove-${Math.min(index,c.mergeFiles.length-2)}`) ?? addButton.current)?.focus());
  }
  const settings = <section aria-labelledby="merge-files-heading">
      <h3 id="merge-files-heading">Selected PDFs <span className="quiet-count">({c.mergeFiles.length})</span></h3>
      <ol className="image-pdf-list" aria-label="PDF file order" tabIndex={c.mergeFiles.length?0:undefined}>
        {c.mergeFiles.map((file,index)=><li key={file.path}>
          <FileCard file={{...file,format:'pdf',category:'document'}} preview={{status:'idle',path:file.path}} onPreviewError={()=>{}} facts={<><span>PDF</span><span>{readableSize(file.sizeBytes)}</span>{file.pages!=null && <span>{file.pages.toLocaleString()} {file.pages===1?'page':'pages'}</span>}</>} actions={<div className="image-pdf-actions" role="group" aria-label={`File ${index+1}: ${file.name}`}>
            <button type="button" className="button button-secondary button-with-icon" disabled={locked || index===0} onClick={()=>c.moveMergeFile(index,-1)}><Icon name="arrowUp"/>Move up</button>
            <button type="button" className="button button-secondary button-with-icon" disabled={locked || index===c.mergeFiles.length-1} onClick={()=>c.moveMergeFile(index,1)}><Icon name="arrowDown"/>Move down</button>
            <RemoveButton id={`pdf-remove-${index}`} label="Remove PDF from merge" disabled={locked} onClick={()=>remove(index)}/>
          </div>} />
          {file.issue && <p className="selection-error" role="alert" dir="auto">{file.name}: {displayPathText(file.issue)} Remove this file or choose a supported copy.</p>}
        </li>)}
      </ol>
      {(c.mergeFiles.length>1 || c.mergeLimitError) && <div className="file-settings-section">
        {c.mergeFiles.length>1 && <p className="field-help numeric-value" role="status">{c.mergePages.toLocaleString()} pages total</p>}
        {c.mergeLimitError && <p className="selection-error" role="alert">{c.mergeLimitError}</p>}
      </div>}
  </section>;
  return <div className="converter">
    <section className="workflow-section" aria-label="PDF files">
      <DropSelection multiple locked={locked} onDrop={c.chooseMergeFiles} onError={message=>featureResults.fail('Merge PDF', message)}>
        <SelectionCard title="Choose or drop PDFs" description="Choose 2–100 PDFs, up to 500 pages and 128 MiB combined. Files merge in list order." actions={<>
          <ConversionAction controller={c} label="Merge PDF" disabled={!c.canMerge} onStart={c.startMerge}/>
          <button ref={addButton} type="button" className={`button ${c.mergeFiles.length?'button-secondary':'button-primary'}`} disabled={locked} onClick={()=>void c.chooseMergeFiles()}>{c.adding?'Checking PDFs…':c.mergeFiles.length?'Add PDFs':'Choose PDFs'}</button>
        </>} footer={c.mergeFiles.length > 0 && settings} />
      </DropSelection>
    </section>
    <section className="workflow-section" aria-labelledby="merge-options-heading">
      <h2 id="merge-options-heading">Page preservation</h2>
      <p className="field-help">Original page sizes, orientation and content are retained without rasterization.</p>
      <Disclosure className="supported-inputs field-help"><summary>PDF requirements and limitations</summary><p>Encrypted, password-protected, unreadable and unsupported PDFs cannot be merged. Page annotations and direct web links may carry over. Internal page-link destinations are not retained. Named links, forms, bookmarks, attachments, layers, accessibility tags and digital signatures are not guaranteed. Check important documents after merging. PDF actions are never executed and remote resources are never fetched during processing.</p></Disclosure>
    </section>
    <JobStatus controller={c} />
  </div>;
}
