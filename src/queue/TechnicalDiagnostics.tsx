import Disclosure from '../components/Disclosure';
import {displayPathText} from '../pathDisplay';
import type {DownloadDiagnostic} from '../downloader/model';
import type {DiagnosticSummary} from './diagnostics';
export default function TechnicalDiagnostics({items}:{items?:readonly (DiagnosticSummary|DownloadDiagnostic)[]}){
 if(!items?.length)return null;
 return <Disclosure className="download-diagnostics field-help"><summary>Technical diagnostics</summary><ol>{items.map((d,i)=><li key={i}><p>{d.stage} · {d.engine} · {d.exitCode===null?'no exit status':'exit '+d.exitCode}{d.selectedIds.length?' · formats '+d.selectedIds.join(', '):''}</p>{'detail' in d&&d.detail&&<pre>{displayPathText(d.detail)}</pre>}</li>)}</ol></Disclosure>;
}
