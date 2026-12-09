import Disclosure from '../components/Disclosure';
import {DropSelection,SelectionCard} from './SelectionCard';
import {customSizeErrors,displayDimension,editDimension,changeUnit,changeDpi,type Unit,type PageSize} from './pageSize';
import { useRef } from 'react';
import type { ConversionController } from './useConversion';
import { ConversionAction } from './ConversionControls';
import { FileCard } from './FileSummary';
import { identifyFile } from './formats';
import Icon from '../components/Icon';
import RemoveButton from '../components/RemoveButton';
import {featureResults} from '../queue/session';

export default function ImagesToPdf({ conversion: c, selecting }: { conversion: ConversionController; selecting: boolean }) {
  const addButton = useRef<HTMLButtonElement>(null);
  const errors=customSizeErrors(c.customSize,c.pageSize);
  const locked = c.busy || c.adding || selecting;
  function remove(index: number) {
    c.removeImage(index);
    requestAnimationFrame(() => (document.getElementById(`image-remove-${Math.min(index,c.images.length-2)}`) ?? addButton.current)?.focus());
  }
  const settings = <>
    <section aria-labelledby="images-pdf-heading">
      <h3 id="images-pdf-heading">Selected Images <span className="quiet-count">({c.images.length})</span></h3>
      <ol className="image-pdf-list" aria-label="Image page order" tabIndex={c.images.length ? 0 : undefined}>
        {c.images.map((file,index) => <li key={file.path}>
        <FileCard file={{...file,...identifyFile(file.name)!}} preview={c.imagePreviews?.[file.path] ?? {status:'loading',path:file.path}} onPreviewError={() => c.failImagePreview(file.path)} actions={
        <div className="image-pdf-actions" role="group" aria-label={`Page ${index+1}: ${file.name}`}>
          <button type="button" className="button button-secondary button-with-icon" disabled={locked || index === 0} onClick={() => c.moveImage(index,-1)}><Icon name="arrowUp"/>Move up</button>
          <button type="button" className="button button-secondary button-with-icon" disabled={locked || index === c.images.length-1} onClick={() => c.moveImage(index,1)}><Icon name="arrowDown"/>Move down</button>
          <RemoveButton id={`image-remove-${index}`} label="Remove image from PDF" disabled={locked} onClick={() => remove(index)}/>
        </div>} />
        </li>)}
      </ol>
    </section>
    <section className="file-settings-section aligned-form-copy" aria-labelledby="pdf-options-heading"><h3 id="pdf-options-heading" className="dropdown-label">PDF options</h3>
      <label className="field-label" htmlFor="pdf-page-size">Page size</label><select id="pdf-page-size" value={c.pageSize} aria-describedby="image-page-defaults" disabled={locked} onChange={e => c.setPageSize(e.target.value as PageSize)}><option value="a4">A4</option><option value="letter">Letter (8.5 × 11 in)</option><option value="legal">Legal (8.5 × 14 in)</option><option value="image">Image sized</option><option value="custom">Custom</option></select>
      <p className="field-help" id="image-page-defaults">{c.pageSize === 'image' ? '150 DPI with no margins.' : 'Fit images inside 0.5-inch (12.7 mm) margins.'} Aspect ratio and image orientation are preserved.</p>
      {c.pageSize==='custom' && <div className="custom-page-size">
        {(['width','height'] as const).map(axis=><div key={axis}><label className="field-label" htmlFor={`custom-${axis}`}>{axis==='width'?'Width':'Height'}</label><input id={`custom-${axis}`} className="text-input" type="number" step="any" value={c.customSize[axis+'Draft' as 'widthDraft'|'heightDraft'] ?? (Number.isFinite(c.customSize[axis])?displayDimension(c.customSize[axis],c.customSize.unit,Number(c.customSize.dpi)):'')} disabled={locked} aria-invalid={Boolean(errors[axis])} aria-describedby={errors[axis]?`custom-${axis}-error`:undefined} onChange={e=>c.setCustomSize(previous=>editDimension(previous,axis,e.target.value))} />{errors[axis]&&<p id={`custom-${axis}-error`} className="selection-error" role="status">{errors[axis]}</p>}</div>)}
        <div><label className="field-label" htmlFor="custom-unit">Unit</label><select id="custom-unit" value={c.customSize.unit} disabled={locked} onChange={e=>c.setCustomSize(previous=>changeUnit(previous,e.target.value as Unit))}><option value="in">Inches</option><option value="cm">Centimeters</option><option value="px">Pixels</option></select></div>
        {c.customSize.unit==='px' && <div><label className="field-label" htmlFor="custom-dpi">DPI</label><input id="custom-dpi" className="text-input" type="number" min="1" max="2400" step="any" value={c.customSize.dpi} aria-invalid={Boolean(errors.dpi)} aria-describedby={errors.dpi?"custom-dpi-error":undefined} disabled={locked} onChange={e=>c.setCustomSize(previous=>changeDpi(previous,e.target.value))} />{errors.dpi&&<p id="custom-dpi-error" className="selection-error" role="status">{errors.dpi}</p>}</div>}

      </div>}
      <Disclosure className="supported-inputs field-help"><summary>Image requirements and quality</summary><p>JPEG, PNG, WebP, BMP, TIFF and HEIC still images. HEIC uses the primary image with HEIF transformations; 8-bit SDR HEVC only (no HDR, wide-gamut/ICC, alpha/gain maps or sequences). Transparency is flattened onto white; PDF images use JPEG quality 90. Other animated/multipage inputs are rejected. Combined limit: 100 million pixels.</p></Disclosure>
    </section>
  </>;
  return <div className="converter">
    <section className="workflow-section" aria-label="Image files">
      <DropSelection multiple locked={locked || c.engineLoading || c.probing} onDrop={c.chooseImages} onError={message=>featureResults.fail('Images to PDF', message)}>
        <SelectionCard title="Choose or drop images" icon="images" description="One still image per page, in list order. Up to 100 images." actions={<>
          {c.images.length>0 && <ConversionAction controller={c} task="Images to PDF" label="Create PDF" disabled={Boolean(c.pageSizeError) || locked || c.engineLoading || c.probing} onStart={c.startImagePdf}/>}
          <button className={`button ${c.images.length?'button-secondary':'button-primary'}`} type="button" ref={addButton} disabled={locked || c.engineLoading || c.probing} onClick={()=>void c.chooseImages()}>{c.adding?'Choosing…':c.images.length?'Add images':'Choose images'}</button>
        </>} footer={c.images.length > 0 && settings} />
      </DropSelection>
    </section>
  </div>;
}
